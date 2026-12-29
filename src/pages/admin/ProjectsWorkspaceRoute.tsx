import React from 'react';
import { useMatch } from 'react-router-dom';
import { AdminProjects } from './AdminProjects';
import { TasksWorkspace } from '../../components/admin/TasksWorkspace';

/** Both routes are siblings in one workspace. Only the active view mounts,
 * retaining its existing source reads, permission checks and cleanup. */
export const ProjectsWorkspaceRoute: React.FC = () => {
  const tasksRoute = useMatch('/admin/tasks');
  return tasksRoute ? <TasksWorkspace /> : <AdminProjects />;
};
