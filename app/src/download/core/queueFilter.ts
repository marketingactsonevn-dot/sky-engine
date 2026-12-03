import type { QueueState } from './types';

export type QueueFilter = 'all' | 'pending' | 'active' | 'done' | 'issues';
type QueueGroup = Exclude<QueueFilter, 'all'>;

const groupForState: Record<QueueState, QueueGroup> = {
  queued: 'pending', probing: 'pending', ready: 'pending',
  downloading: 'active', merging: 'active',
  done: 'done', failed: 'issues', cancelled: 'issues',
};

export function queueGroup(state: QueueState): QueueGroup {
  return groupForState[state];
}
