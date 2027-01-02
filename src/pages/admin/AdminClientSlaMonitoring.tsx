import {ClientServiceWorkspace} from '../../components/admin/clients/ClientServiceControls';
import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdminModuleHeader, AdminPageShell, AdminSectionTabs, AdminWorkspaceBreadcrumb } from '../../components/admin/AdminModulePrimitives';
import { CLIENT_SERVICE_TABS, ClientSourceWorkspace, ClientSourceWorksheet } from '../../components/admin/clients/ClientWorkspace';

export const AdminClientSlaMonitoring: React.FC = () => {
  const [params] = useSearchParams();
  const active = CLIENT_SERVICE_TABS.find(item => item.key === params.get('view'))?.key || 'sla-monitoring';
  return <AdminPageShell featureSlug="client-sla-monitoring-module" className="ams-clients-module">
    <AdminModuleHeader slug="client-sla-monitoring-header" title="Service & Health" eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Clients','Service & Health',CLIENT_SERVICE_TABS.find(tab=>tab.key===active)?.label||'SLA Monitoring']}/>} description="Review service commitments, client issues and relationship evidence." />
    <AdminSectionTabs ariaLabel="Service and health worksheets" activeKey={active} className="ams-operational-tabs" items={CLIENT_SERVICE_TABS} />
    {active==='client-health'?<ClientSourceWorkspace worksheet={active as ClientSourceWorksheet} />:<ClientServiceWorkspace worksheet={active}/>}
  </AdminPageShell>;
};
export default AdminClientSlaMonitoring;
