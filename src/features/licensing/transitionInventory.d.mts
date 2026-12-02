import type {QueueEntry} from '../../lib/fieldQueue';
export function transitionInventory(userId:string,entries:QueueEntry[],at?:string):{format:string;version:number;exportedAt:string;userId:string;total:number;blocked:number;inconsistent:number;institutions:string[];entries:QueueEntry[]};
