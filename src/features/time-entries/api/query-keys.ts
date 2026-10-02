export const timeEntriesKeys = {
  all: ['time-entries'] as const,
  list: (range: { from: Date; to: Date }) =>
    [...timeEntriesKeys.all, 'list', range.from.getTime(), range.to.getTime()] as const,
  running: () => [...timeEntriesKeys.all, 'running'] as const,
  projectColors: () => [...timeEntriesKeys.all, 'project-colors'] as const,
}
