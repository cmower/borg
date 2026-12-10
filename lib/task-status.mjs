export const taskStatuses = ['TODO', 'DONE', 'CANCELLED'];
export const normalizeTaskStatus = status => ['NEXT', 'WAITING'].includes(status) ? 'TODO' : status;
export const isClosedStatus = status => status === 'DONE' || status === 'CANCELLED';
export const closedDateField = task => task.status === 'CANCELLED' ? 'cancelledOn' : 'completedOn';
export const closedDate = task => isClosedStatus(task.status) ? task[closedDateField(task)] || '' : '';
export const closedDateLabel = task => task.status === 'CANCELLED' ? 'Cancelled on' : 'Completed on';
