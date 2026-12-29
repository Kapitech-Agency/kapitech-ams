import React,{useState} from 'react';
import { CalendarDays, FileText, UsersRound } from 'lucide-react';
import { AdminFilterToolbar, AdminFilterField } from '../AdminFilterToolbar';
import { AdminDataTableShell, AdminMetricStrip, AdminModuleNotice, AdminPanel, AdminStatusBadge } from '../AdminModulePrimitives';
import { DashboardEmptyState } from '../DashboardEmptyState';
import { DashboardControl } from '../DashboardControls';
import { CustomSelect } from '../../ui/CustomSelect';
import CustomDatePicker from '../../ui/CustomDatePicker';

const currentMonth=()=>{const now=new Date();return now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');};

/** A visible frontend design only. It does not read or infer history from the applicant register. */
export function RecruitmentHistoryPreview({isId,onOpenApplicants}:{isId:boolean;onOpenApplicants:()=>void}){
 const [query,setQuery]=useState(''),[event,setEvent]=useState('all'),[month,setMonth]=useState(currentMonth);
 const t=(en:string,id:string)=>isId?id:en;
 const metrics=[t('Recorded events','Peristiwa tercatat'),t('Applicant decisions','Keputusan pelamar'),t('Status changes','Perubahan status')];
 const labels=[t('Event date','Tanggal peristiwa'),t('Applicant / job','Pelamar / lowongan'),t('Event','Peristiwa'),t('Previous / new stage','Tahap sebelumnya / baru'),t('Reviewer','Peninjau'),t('Decision note','Catatan keputusan')];
 return <section role="tabpanel" id="careers-recruitment-history-panel" aria-labelledby="careers-recruitment-history-tab" tabIndex={0} className="ams-cms-preview-body" data-ams-feature-slug="cms-careers-history-preview">
  <AdminModuleNotice tone="warning"><strong>{t('Frontend design preview.','Pratinjau desain frontend.')}</strong> {t('Recruitment event history is not connected. No historical events, figures or actions are available yet.','Riwayat peristiwa rekrutmen belum terhubung. Data, angka, dan tindakan riwayat belum tersedia.')}</AdminModuleNotice>
  <AdminMetricStrip metrics={metrics.map((label,index)=>({id:'history-'+index,label,value:'—',context:t('Source not connected','Sumber belum terhubung'),icon:index===0?<CalendarDays size={15}/>:index===1?<UsersRound size={15}/>:<FileText size={15}/>}))}/>
  <AdminPanel title={t('Recruitment history','Riwayat rekrutmen')} description={t('Chronological events from the future authorized recruitment source.','Peristiwa kronologis dari sumber rekrutmen yang berwenang.')} className="ams-operational-panel ams-overview-panel ams-cms-register" actions={<AdminStatusBadge tone="warning">{t('Not connected','Belum terhubung')}</AdminStatusBadge>}>
   <AdminFilterToolbar slug="cms-careers-history-filters" compactFields searchValue={query} onSearchChange={setQuery} searchLabel={t('Search history','Cari riwayat')} searchPlaceholder={t('Search applicant, job or reviewer…','Cari pelamar, lowongan, atau peninjau…')} activeFilterCount={Number(event!=='all')} onReset={()=>{setQuery('');setEvent('all');setMonth(currentMonth());}} actions={<CustomDatePicker stable matchAnchorWidth type="month" aria-label={t('Preview event month','Bulan peristiwa pratinjau')} className="w-[var(--ams-v2-calendar-width,22rem)] max-w-full" triggerClassName="h-9 min-h-9 ams-stable-period-trigger" value={month} onChange={setMonth}/>}>
    <AdminFilterField label={t('Event type','Jenis peristiwa')}><CustomSelect stable aria-label={t('Event type','Jenis peristiwa')} value={event} onChange={setEvent} options={[{value:'all',label:t('All event types','Semua jenis peristiwa')},{value:'stage',label:t('Stage change','Perubahan tahap')},{value:'decision',label:t('Decision','Keputusan')} ]}/></AdminFilterField>
   </AdminFilterToolbar>
   <AdminDataTableShell embedded><div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('Recruitment history table layout','Tata letak tabel riwayat rekrutmen')}><table className="ams-data-table w-full min-w-[760px]"><thead><tr>{labels.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead></table></div>
   <DashboardEmptyState inset icon={<FileText size={17}/>} title={t('History source not connected','Sumber riwayat belum terhubung')} description={t('Current applicant status is not a history of past decisions. Review saved applicants in their existing register.','Status pelamar saat ini bukan riwayat keputusan. Tinjau pelamar di register yang sudah tersedia.')} action={<DashboardControl variant="action" onClick={onOpenApplicants}>{t('Open Applicants','Buka Pelamar')}</DashboardControl>}/></AdminDataTableShell>
  </AdminPanel>
 </section>;
}
