'use client'

import { useRouter } from 'next/navigation'
import DeleteGuard from '@/components/DeleteGuard'
import type { DeleteTarget } from '@/lib/delete-impact'

// The row-level Delete used in record tables. Wraps DeleteGuard so each table
// does not have to build its own FormData, and refreshes the list afterwards.
export default function DeleteGuardRow({
  target, id, name, run, nameField = 'name', label = 'Delete',
}: {
  target: DeleteTarget
  id: string
  name: string
  /** The page's own server action, so revalidation stays where it was. */
  run: (formData: FormData) => Promise<void>
  /** The field the action reads the display name from, for its error message. */
  nameField?: string
  label?: string
}) {
  const router = useRouter()
  return (
    <DeleteGuard
      target={target} id={id} name={name} label={label} className="dg-link"
      onDeleted={async () => {
        const formData = new FormData()
        formData.set('id', id)
        formData.set(nameField, name)
        await run(formData)
        router.refresh()
      }}
    />
  )
}
