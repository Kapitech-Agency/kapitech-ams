import React from 'react';
import { useMatch } from 'react-router-dom';
import { AdminClients } from './AdminClients';
import { AdminContracts } from './AdminContracts';
import { AdminClientRetainers } from './AdminClientRetainers';
import { AdminClientSlaMonitoring } from './AdminClientSlaMonitoring';
import '../../components/admin/clients/ClientsWorkspace.css';

/** Shared lazy boundary; only the selected canonical source view mounts. */
export const ClientsWorkspaceRoute: React.FC = () => {
  const contracts = useMatch('/admin/contracts');
  const retainers = useMatch('/admin/clients/retainers');
  const service = useMatch('/admin/clients/sla-monitoring');
  if (contracts) return <AdminContracts />;
  if (retainers) return <AdminClientRetainers />;
  if (service) return <AdminClientSlaMonitoring />;
  return <AdminClients />;
};
