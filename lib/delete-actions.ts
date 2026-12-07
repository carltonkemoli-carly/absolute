'use server'

import { revalidatePath } from 'next/cache'
import { requireFinance, requireOperations } from '@/lib/auth'
import { deleteDependents, saveRecord } from '@/lib/db'
import { assessDelete, type DeleteTarget, type DeleteVerdict } from '@/lib/delete-impact'

// Asked before the dialog opens, so the warning can name real records and real
// shillings instead of a generic "are you sure".
export async function checkDeleteAction(target: DeleteTarget, id: string, name: string): Promise<DeleteVerdict> {
  await requireOperations()
  try {
    return assessDelete(target, name, await deleteDependents(target, id))
  } catch (error) {
    // A failed lookup must not read as "nothing depends on this".
    return {
      allowed: false,
      severity: 'destroys',
      requireTypedName: false,
      headline: 'Cannot check what this delete would affect',
      detail: [
        (error as Error).message,
        'Nothing has been deleted. Try again in a moment — deleting without this check could remove records that other months depend on.',
      ],
    }
  }
}

// The alternative the warning offers, so a refusal ends in something done
// rather than a dead end.
export async function retireVehicleAction(id: string): Promise<{ error: string | null }> {
  await requireFinance()
  const { error } = await saveRecord('vehicles', { status: 'retired' }, id)
  revalidatePath('/vehicles')
  revalidatePath('/dispatch')
  return { error }
}

export async function deactivateDriverAction(id: string): Promise<{ error: string | null }> {
  await requireOperations()
  const { error } = await saveRecord('drivers', { status: 'inactive' }, id)
  revalidatePath('/drivers')
  revalidatePath('/dispatch')
  return { error }
}
