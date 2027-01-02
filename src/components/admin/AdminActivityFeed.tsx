import React from 'react';
import { Clock3 } from '../../lib/untitled-ui-icon-bridge';
export interface AdminActivityEntry {
  key: string | number;
  title: React.ReactNode;
  time: React.ReactNode;
  description?: React.ReactNode;
}
/** A read-only timeline of supplied, authorized events; no inferred history. */
export const AdminActivityFeed: React.FC<{entries:AdminActivityEntry[];label?:string;emptyText?:string}> = ({entries,label='Recorded activity',emptyText='No recorded activity.'}) => entries.length?(
  <ol className="ams-activity-feed" aria-label={label}>{entries.map(entry=><li key={entry.key} className="ams-activity-feed__event"><span className="ams-activity-feed__marker" aria-hidden="true"><Clock3 size={13}/></span><div className="min-w-0"><div className="ams-activity-feed__title">{entry.title}</div><div className="ams-activity-feed__time">{entry.time}</div>{entry.description&&<div className="ams-activity-feed__description">{entry.description}</div>}</div></li>)}</ol>
):<p className="mt-2 text-xs text-muted" role="status">{emptyText}</p>;