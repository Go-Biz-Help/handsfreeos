import type { TaskOut } from '@hfos/core';

/**
 * Where tapping a task goes, under the business: its lead, its customer or its company, or nowhere when it's on none
 * of them. Tasks (More) and Today beside Home on the iPhone Duo both open a task this way.
 */
export function taskRecordPath(task: TaskOut): string | null {
  if (task.lead) return `leads/${task.lead.id}`;
  if (task.person) return `customers/people/${task.person.id}`;
  if (task.company) return `customers/companies/${task.company.id}`;
  return null;
}
