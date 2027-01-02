import React from 'react';
import { cn } from '../../lib/cn';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {}

export const Skeleton: React.FC<SkeletonProps> = ({ className, ...props }) => (
  <div
    aria-hidden="true"
    className={cn('animate-pulse rounded-control bg-line/70', className)}
    {...props}
  />
);

export const WorkspaceLoadingPlaceholder: React.FC<{label:string;showHeader?:boolean}> = ({label,showHeader=true}) => (
  <div className="ams-workspace-loading min-w-0 space-y-5" role="status" aria-label={label} aria-busy="true">
    {showHeader&&<div className="space-y-2">
      <div className="h-5 w-44 max-w-full rounded-control bg-line/60" />
      <div className="h-3 w-64 max-w-full rounded-control bg-line/40" />
    </div>}
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {[0, 1, 2].map((item) => (
        <div key={item} className="h-20 rounded-card border border-line bg-panel p-4">
          <div className="h-3 w-20 rounded-control bg-line/50" />
          <div className="mt-4 h-5 w-14 rounded-control bg-line/40" />
        </div>
      ))}
    </div>
    <div className="rounded-card border border-line bg-panel p-4">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="h-4 w-36 rounded-control bg-line/50" />
        <div className="h-8 w-24 rounded-control bg-line/40" />
      </div>
      <div className="space-y-3">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="grid grid-cols-3 gap-3">
            <div className="h-3 rounded-control bg-line/40" />
            <div className="h-3 rounded-control bg-line/30" />
            <div className="h-3 rounded-control bg-line/30" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

export default Skeleton;
