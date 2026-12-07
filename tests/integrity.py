"""Synthetic integration tests against a disposable PostgreSQL database.
Run: python tests/integrity.py [container-name]   (Docker; default absolute-test-db)
 or: python tests/integrity.py local              (a PostgreSQL server on this machine,
                                                    reached as the postgres OS user)
Creates and drops its own database; never accepts a remote database URL.
"""
import concurrent.futures
import json
from pathlib import Path
import subprocess
import sys
import uuid

container = sys.argv[1] if len(sys.argv) > 1 else 'absolute-test-db'
database = 'act_synthetic_' + uuid.uuid4().hex
root = Path(__file__).resolve().parents[1]

PSQL = (['runuser', '-u', 'postgres', '--', 'psql'] if container == 'local'
        else ['docker', '--host=unix:///var/run/docker.sock', 'exec', '-i', container, 'psql', '-U', 'postgres'])

def sql(text, ok=True, db=database):
    r = subprocess.run(PSQL + ['-X', '-d', db, '-At', '-v', 'ON_ERROR_STOP=1'],
                       input=text, text=True, capture_output=True)
    if ok and r.returncode:
        raise AssertionError(r.stderr)
    if not ok:
        assert r.returncode != 0, 'Expected database rejection'
    return r

def uid(): return str(uuid.uuid4())
owner, accountant, office, driver = [uid() for _ in range(4)]
contractor, v, d = uid(), uid(), uid()
def as_user(user, statement):
    return f"set role authenticated; set request.jwt.claim.sub='{user}'; {statement}"

def trip(id=None, date='2026-11-10', time='10:00', resource=None, status='assigned', amount=1250):
    id = id or uid()
    vehicle = f"'{resource}'" if resource else 'null'
    pickup = f"'{time}'" if time is not None else 'null'
    return f"insert into trips(id,trip_date,pickup_time,client_name,contractor_id,vehicle_id,amount,status) values('{id}','{date}',{pickup},'Synthetic passenger','{contractor}',{vehicle},{amount},'{status}');"

def invoice(ids, start='2026-11-01', end='2026-11-30'):
    payload = json.dumps(dict(contractor_id=contractor,period_start=start,period_end=end,amount=0,amount_paid=999999))
    return f"select create_invoice_for_trips('{payload}'::jsonb, ARRAY[{','.join(repr(x) for x in ids)}]::uuid[]);"

try:
    # Supabase provides these roles; a bare PostgreSQL server does not.
    sql("do $$ begin if not exists (select from pg_roles where rolname='authenticated') then create role authenticated; end if; "
        "if not exists (select from pg_roles where rolname='anon') then create role anon; end if; end $$;", db='postgres')
    sql(f'create database {database}', db='postgres')
    sql("""create schema auth;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth,public to authenticated,anon;
""" + (root/'lib/schema.sql').read_text() + (root/'lib/migration-company.sql').read_text()
        + (root/'lib/migration-integrity.sql').read_text()
        + (root/'lib/migration-invoice-payments.sql').read_text()
        + '\ngrant select,insert,update,delete on all tables in schema public to authenticated;')
    for user, role in [(owner,'owner'),(accountant,'accountant'),(office,'office'),(driver,'driver')]:
        sql(f"insert into auth.users(id,email) values('{user}','synthetic-{role}@example.invalid'); update profiles set role='{role}' where id='{user}';")
    sql(f"insert into contractors(id,name) values('{contractor}','Synthetic contractor'); insert into vehicles(id,plate) values('{v}','TEST-ONLY'); insert into drivers(id,name) values('{d}','Synthetic driver');")
    sql(as_user(office,f"update profiles set full_name='Synthetic name' where id='{office}';"))
    sql(as_user(office,f"update profiles set role='owner' where id='{office}';"),ok=False)
    sql(as_user(owner,f"update profiles set role='accountant' where id='{office}'; update profiles set role='office' where id='{office}';"))
    print('PASS: self escalation denied; self name and owner role management allowed')
    for user in [office,driver]:
        sql(as_user(user,"insert into invoices(amount) values(1);"),ok=False)
        assert sql(as_user(user,'select count(*) from invoices;')).stdout.strip().endswith('0')
    sql(as_user(driver,trip()),ok=False)
    sql(as_user(office,trip()))
    print('PASS: finance RLS and driver operational denial')
    t1,t2=uid(),uid()
    sql(trip(t1,status='completed')+trip(t2,amount=2750,status='completed'))
    booked,cancelled,no_fare=uid(),uid(),uid()
    sql(trip(booked,time='15:00',status='booked')+trip(cancelled,time='17:00',status='cancelled'))
    sql(trip(no_fare,time='19:00',status='completed',amount=0))
    sql(as_user(owner,invoice([booked])),ok=False)
    sql(as_user(owner,invoice([cancelled])),ok=False)
    sql(as_user(owner,invoice([no_fare])),ok=False)
    sql(as_user(office,invoice([t1,t2])),ok=False)
    sql(as_user(owner,invoice([t1,uid()])),ok=False)
    assert sql('select count(*) from invoices').stdout.strip()=='0'
    sql(as_user(accountant,invoice([t1,t2])))
    assert sql('select amount,amount_paid from invoices').stdout.strip()=='4000.00|0.00'
    sql(as_user(owner,"update invoices set amount_paid=4001;"),ok=False)
    sql(as_user(owner,"update invoices set amount_paid=-1;"),ok=False)
    sql(as_user(office,f"update trips set invoice_id=null where id='{t1}';"),ok=False)
    sql(as_user(owner,invoice([t1])),ok=False)
    assert sql('select count(*) from invoices').stdout.strip()=='1'
    assert sql(f"select count(*) from trips where id in ('{t1}','{t2}') and invoice_id is not null").stdout.strip()=='2'
    sql(as_user(owner,'delete from invoices;'))
    assert sql('select count(*) from trips where invoice_id is not null').stdout.strip()=='0'
    print('PASS: atomic invoice total/linking; invalid selection rollback; billed trip rejection; FK release')
    # A trigger failure during linking must roll back the inserted invoice.
    sql("create function fail_link() returns trigger language plpgsql as $$ begin raise exception 'synthetic linking failure'; end $$; create trigger fail_link before update of invoice_id on trips for each row execute function fail_link();")
    sql(as_user(owner,invoice([t1,t2])),ok=False)
    assert sql('select count(*) from invoices').stdout.strip()=='0'
    sql('drop trigger fail_link on trips;')
    print('PASS: linking failure leaves no partial invoice')
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        def race(_):
            return sql(as_user(owner,'begin;'+invoice([t1,t2])+'select pg_sleep(0.3); commit;'),ok=True)
        futures=[pool.submit(race,i) for i in range(2)]
        results=[]
        for f in futures:
            try: f.result(); results.append(True)
            except AssertionError: results.append(False)
    assert sum(results)==1
    assert sql('select count(*) from invoices').stdout.strip()=='1'
    extra=uid(); sql(trip(extra,status='completed'))
    sql(as_user(owner,invoice([extra])),ok=False)
    assert sql(f"select invoice_id is null from trips where id='{extra}'").stdout.strip()=='t'
    print('PASS: concurrent invoice requests create exactly one invoice; same-period different trips rejected')
    sql(trip(resource=v,time='23:30'))
    sql(trip(resource=v,date='2026-11-11',time='00:30'),ok=False)
    sql(trip(resource=v,date='2026-11-11',time='01:30'))
    sql(trip(resource=v,date='2026-11-11',time=None),ok=False)
    sql(trip(resource=v,time='23:40',status='cancelled'))
    print('PASS: cross-midnight overlaps denied; adjacent windows allowed; unknown time reserves day; cancellation releases')
    # The column default is 'completed' (history), so live jobs name their status.
    sql(f"insert into trips(trip_date,client_name,driver_id,pickup_time,status) values('2026-11-12','Synthetic','{d}','09:00','assigned');")
    sql(f"insert into trips(trip_date,client_name,driver_id,pickup_time,status) values('2026-11-12','Synthetic','{d}','09:30','assigned');",ok=False)
    sql(f"insert into trips(trip_date,client_name,driver_id,pickup_time) values('2026-11-12','Synthetic','{d}','09:30');")
    free=uid(); sql(trip(free,date='2026-11-12',time='10:00'))
    sql(f"update trips set driver_id='{d}' where id='{free}';",ok=False)
    sql(trip(date='2026-11-12',time='25:00',resource=v),ok=False)
    print('PASS: driver conflicts and direct-edit bypass denied; invalid time rejected')
    # Finished work is history, not a reservation: any number of completed trips
    # may share a vehicle on a day, with or without pickup times.
    sql(trip(date='2026-11-20',time=None,resource=v,status='completed')+trip(date='2026-11-20',time=None,resource=v,status='completed')
        +trip(date='2026-11-20',time='09:10',resource=v,status='completed'))
    sql(trip(date='2026-11-20',time='09:00',resource=v))
    sql(trip(date='2026-11-20',time='09:30',resource=v),ok=False)
    held=uid(); sql(trip(held,date='2026-11-21',time='09:00',resource=v))
    sql(trip(date='2026-11-21',time='09:30',resource=v),ok=False)
    sql(f"update trips set status='completed' where id='{held}';")
    sql(trip(date='2026-11-21',time='09:30',resource=v))
    sql(f"update trips set status='assigned' where id='{held}';",ok=False)
    print('PASS: completed trips do not reserve; live jobs still cannot overlap; completing releases; reopening rechecks')
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        def race_dispatch(_):
            try:
                sql('begin;'+trip(resource=v,date='2026-11-15')+'select pg_sleep(0.3); commit;')
                return True
            except AssertionError: return False
        assert sum(pool.map(race_dispatch,range(2)))==1
    print('PASS: concurrent dispatch requests cannot double book')

    # Payment ledger: amount_paid and paid_date follow the receipts by trigger.
    pa, pb = uid(), uid()
    sql(trip(pa, date='2026-12-01', status='completed') + trip(pb, date='2026-12-02', amount=2750, status='completed'))
    sql(as_user(accountant, invoice([pa, pb], start='2026-12-01', end='2026-12-31')))
    inv = sql("select id from invoices where period_start='2026-12-01'").stdout.strip()
    pay = lambda amount, day, method="'mpesa'", ref="'QK1'", user=accountant: as_user(user, f"insert into invoice_payments(invoice_id,amount,paid_on,method,reference) values('{inv}',{amount},'{day}',{method},{ref});")
    sql(pay(1000, '2026-12-05'))
    assert sql(f"select amount_paid, paid_date is null from invoices where id='{inv}'").stdout.strip() == '1000.00|t'
    sql(pay(3001, '2026-12-06'), ok=False)                       # over the invoice
    sql(pay(0, '2026-12-06'), ok=False)                          # nothing received
    sql(pay(10, '2026-12-06', method="'crypto'"), ok=False)      # unknown method
    sql(pay(10, '2026-12-06', user=office), ok=False)            # finance only
    assert sql(as_user(office, 'select count(*) from invoice_payments;')).stdout.strip().endswith('0')
    sql(pay(3000, '2026-12-09', method="'bank'", ref="'TRF9'"))
    assert sql(f"select amount_paid, paid_date from invoices where id='{inv}'").stdout.strip() == '4000.00|2026-12-09'
    sql(as_user(owner, f"update invoices set amount=3500 where id='{inv}';"), ok=False)   # below what was received
    sql(as_user(accountant, f"delete from invoice_payments where invoice_id='{inv}' and amount=3000;"))
    assert sql(f"select amount_paid, paid_date is null from invoices where id='{inv}'").stdout.strip() == '1000.00|t'
    sql(as_user(owner, f"delete from invoices where id='{inv}';"))
    assert sql(f"select count(*) from invoice_payments where invoice_id='{inv}'").stdout.strip() == '0'
    # An invoice that carried amount_paid before the ledger existed gets one opening row.
    legacy = uid()
    sql(f"insert into invoices(id,contractor_id,amount,amount_paid,paid_date,issue_date) values('{legacy}','{contractor}',500,500,'2026-10-01','2026-09-01');")
    sql((root/'lib/migration-invoice-payments.sql').read_text())
    assert sql(f"select count(*), sum(amount) from invoice_payments where invoice_id='{legacy}'").stdout.strip() == '1|500.00'
    assert sql(f"select amount_paid, paid_date from invoices where id='{legacy}'").stdout.strip() == '500.00|2026-10-01'
    sql((root/'lib/migration-invoice-payments.sql').read_text())
    assert sql(f"select count(*) from invoice_payments where invoice_id='{legacy}'").stdout.strip() == '1', 'rerunning the migration adds nothing'
    print('PASS: payment ledger drives amount_paid and paid_date; overpayment, zero, unknown method and office writes refused; removal reopens; cascade on delete; opening balances once')

    # ---------------------------------------------------------------------
    # Why lib/delete-impact.ts exists. This asserts the destructive schema
    # behaviour it guards against, so if a future migration ever makes these
    # links safe, this test fails and the guard can be relaxed on evidence
    # rather than on a hunch.
    # ---------------------------------------------------------------------
    doomed = uid()
    sql(f"insert into vehicles(id,plate,status,ownership) values('{doomed}','KDZ 999Z','active','owned');")
    sql(f"insert into fuel_entries(fuel_date,vehicle_id,amount) values('2026-11-02','{doomed}',7400),('2026-11-09','{doomed}',6100);")
    sql(f"insert into vehicle_services(vehicle_id,service_date,cost) values('{doomed}','2026-11-11',18000);")
    kept = uid()
    sql(trip(kept, date='2026-11-12', resource=doomed, status='completed', amount=9000))
    assert sql(f"select count(*) from fuel_entries where vehicle_id='{doomed}'").stdout.strip() == '2'

    costs_before = sql("select coalesce(sum(amount),0) from fuel_entries").stdout.strip()
    sql(as_user(owner, f"delete from vehicles where id='{doomed}';"))

    # The cascade: the car's fuel and servicing are gone, not merely detached.
    assert sql(f"select count(*) from fuel_entries where vehicle_id='{doomed}'").stdout.strip() == '0', \
        'fuel_entries.vehicle_id is on delete cascade — deleting a car destroys its fuel history'
    assert sql(f"select count(*) from vehicle_services where vehicle_id='{doomed}'").stdout.strip() == '0', \
        'vehicle_services.vehicle_id is on delete cascade — deleting a car destroys its servicing history'
    assert sql("select coalesce(sum(amount),0) from fuel_entries").stdout.strip() != costs_before, \
        'recorded costs fell, so every month that car worked in now reports more profit than it made'

    # The trip survives with its revenue intact but no longer belongs to a car.
    assert sql(f"select count(*), bool_and(vehicle_id is null) from trips where id='{kept}'").stdout.strip() == '1|t', \
        'trips.vehicle_id is on delete set null — the fare stays and stops being attributable'
    print('PASS: deleting a vehicle really does destroy its fuel and service history in Postgres — '
          'the behaviour lib/delete-impact.ts refuses to let happen by accident')
finally:
    sql(f'drop database if exists {database} with (force)', db='postgres')
