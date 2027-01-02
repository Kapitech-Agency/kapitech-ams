import {useLiveRefresh} from '../../lib/liveWorkspace';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, Bell, BellOff, Check, CheckCheck, ClipboardCheck, CircleDollarSign, FolderKanban, Inbox, RefreshCw, X } from '../../lib/untitled-ui-icon-bridge';
import Button from '../ui/Button';
import { api } from '../../lib/apiClient';
import { getAdminSession } from '../../lib/adminAuth';
import { getAmsRole } from '../../lib/amsNavigationAccess';
import { useLanguage } from '../../lib/LanguageContext';
import { DropdownPortal } from '../ui/DropdownPortal';
import { Skeleton } from '../ui/Skeleton';
import { filterNotifications, formatNotificationTime, isPriorityNotification, markConfirmedNotificationsRead, normalizeNotifications, notificationDateGroup, notificationDestination, NOTIFICATION_GROUP_ORDER, type NotificationCategory, type NotificationFilter, type NotificationItem } from '../../lib/notificationPresentation';
import './AdminNotificationCenter.css';

const PAGE_SIZE = 30;
const categoryIcons = {lead:Inbox,finance:CircleDollarSign,approval:ClipboardCheck,project:FolderKanban,system:Bell,other:Bell};
type PendingRead = { kind: 'one'; id: string } | { kind: 'all' };

export const AdminNotificationCenter: React.FC = () => {
  const { language } = useLanguage();
  const session = getAdminSession();
  const userId = session?.user.id || '';
  const role = session?.user ? getAmsRole(session.user) : null;
  const location = useLocation();
  const t = useCallback((en: string,id: string) => language === 'id' ? id : en,[language]);
  const [items,setItems] = useState<NotificationItem[]>([]);
  const [open,setOpen] = useState(false);
  const [filter,setFilter] = useState<NotificationFilter>('all');
  const [limit,setLimit] = useState(PAGE_SIZE);
  const [counts,setCounts]=useState<{total:number;unread:number;priority:number}|null>(null);
  const [nextCursor,setNextCursor]=useState<string|null>(null);
  const [expanded,setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [hasLoaded,setHasLoaded] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState<string|null>(null);
  const [actionMessage,setActionMessage] = useState<string|null>(null);
  const [pending,setPending] = useState<PendingRead|null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstFilterRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lifecycleRef = useRef(0);
  const mountedRef = useRef(false);
  const requestRef = useRef(0);
  const readingRef = useRef(false);
  const writingRef = useRef(false);

  const refresh = useCallback(async (silent = false) => {
    if (!mountedRef.current || !userId || readingRef.current || writingRef.current) return;
    readingRef.current = true;
    const request = ++requestRef.current;
    if (!silent) setLoading(true);
    const current = () => mountedRef.current && requestRef.current === request;
    try {
      const res = await api.notifications.getAll();
      if (!current()) return;
      if (!res.success || !Array.isArray(res.data?.notifications)) {
        setError(t('Notifications could not be loaded.','Notifikasi tidak dapat dimuat.'));
        return;
      }
      setItems(normalizeNotifications(res.data.notifications));
      setCounts(typeof res.data.total==='number'&&typeof res.data.unread==='number'&&typeof res.data.priority==='number'?{total:res.data.total,unread:res.data.unread,priority:res.data.priority}:null);
      setNextCursor(res.data.nextCursor||null);
      setHasLoaded(true);
      setError(null);
    } catch {
      if (current()) setError(t('Notifications could not be loaded.','Notifikasi tidak dapat dimuat.'));
    } finally {
      if (current()) {
        readingRef.current = false;
        setLoading(false);
      }
    }
  },[userId,t]);

  useLiveRefresh(['notifications'],()=>refresh(true),{allowDialogs:true,allowHidden:true,defer:()=>readingRef.current||writingRef.current,minInterval:800});
  useEffect(() => {
    mountedRef.current = true;
    ++lifecycleRef.current;
    setItems([]);setCounts(null);setNextCursor(null);setHasLoaded(false);setLoading(true);setError(null);setPending(null);setActionMessage(null);
    setFilter('all');setLimit(PAGE_SIZE);setExpanded(new Set());
    void refresh();

    return () => {
      mountedRef.current = false;
      ++lifecycleRef.current;
      ++requestRef.current;
      readingRef.current = false;
      writingRef.current = false;

    };
  },[refresh]);

  useEffect(() => { setOpen(false); },[location.key]);

  useEffect(() => {
    if (!open) return;
    void refresh(true);
    // The shared portal measures and positions itself on the next frame.
    // Move keyboard focus into the now-visible nonmodal dialog, once per open.
    let secondFrame = 0;
    const frame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => firstFilterRef.current?.focus({preventScroll:true}));
    });
    return () => { cancelAnimationFrame(frame);cancelAnimationFrame(secondFrame); };
  },[open,refresh]);

  const unread = counts?.unread??items.filter(item=>!item.isRead).length;
  const priority = counts?.priority??items.filter(isPriorityNotification).length;
  const filtered = useMemo(() => filterNotifications(items,filter),[items,filter]);
  const visible = filtered.slice(0,limit);
  const now = new Date();
  const dateGroups = NOTIFICATION_GROUP_ORDER.map(key=>({key,items:visible.filter(item=>notificationDateGroup(item.createdAt,now)===key)})).filter(group=>group.items.length);
  const writeDisabled = Boolean(error || loading || !hasLoaded || pending);
  const closePanel = () => {setOpen(false);triggerRef.current?.focus({preventScroll:true});};
  const changeFilter = (value:NotificationFilter) => {setFilter(value);setLimit(PAGE_SIZE);listRef.current?.scrollTo({top:0,behavior:'auto'});};

  async function performRead(ids: string[], kind: PendingRead, operation: () => Promise<{success:boolean}>) {
    // Only server-acknowledged writes update the read indicator. Ignore any
    // earlier polling response and reconcile once from the authoritative API.
    if ((!ids.length&&kind.kind!=='all') || writeDisabled || writingRef.current || !userId) return;
    writingRef.current = true;
    ++requestRef.current;
    readingRef.current = false;
    const lifecycle = lifecycleRef.current;
    setPending(kind);setActionMessage(null);
    const current = () => mountedRef.current && lifecycleRef.current === lifecycle;
    try {
      const result = await operation();
      if (!current()) return;
      if (result.success) {setItems(previous=>markConfirmedNotificationsRead(previous,ids));setCounts(previous=>previous?{...previous,unread:kind.kind==='all'?0:Math.max(0,previous.unread-ids.length)}:null);}
      else setActionMessage(t('Read status could not be confirmed. Review the refreshed list before retrying.','Status baca belum terkonfirmasi. Periksa daftar setelah dimuat ulang.'));
    } catch {
      if (current()) setActionMessage(t('Read status could not be confirmed. Review the refreshed list before retrying.','Status baca belum terkonfirmasi. Periksa daftar setelah dimuat ulang.'));
    } finally {
      if (current()) {
        writingRef.current = false;
        setPending(null);
        void refresh(true);
      }
    }
  }

  async function loadMore(){
    if(visible.length<filtered.length){setLimit(value=>value+PAGE_SIZE);return;}
    if(!nextCursor||readingRef.current||writingRef.current||!userId)return;
    readingRef.current=true;setLoading(true);const request=++requestRef.current;
    const current=()=>mountedRef.current&&requestRef.current===request;
    try{
      const res=await api.notifications.getAll(nextCursor);
      if(!current())return;
      if(!res.success||!res.data?.notifications){setError(t('Notifications could not be loaded.','Notifikasi tidak dapat dimuat.'));return;}
      const next=normalizeNotifications(res.data.notifications);
      setItems(previous=>{const ids=new Set(previous.map(n=>n.id));return [...previous,...next.filter(n=>!ids.has(n.id))];});
      setNextCursor(res.data.nextCursor||null);setLimit(value=>value+PAGE_SIZE);setError(null);
      if(typeof res.data.total==='number'&&typeof res.data.unread==='number'&&typeof res.data.priority==='number')setCounts({total:res.data.total,unread:res.data.unread,priority:res.data.priority});
    }catch{if(current())setError(t('Notifications could not be loaded.','Notifikasi tidak dapat dimuat.'));}
    finally{if(current()){readingRef.current=false;setLoading(false);}}
  }
  const markRead = async (id: string) => {
    if (!items.some(item=>item.id===id && !item.isRead)) return;
    await performRead([id],{kind:'one',id},()=>api.notifications.markRead(encodeURIComponent(id)));
  };
  const markAllRead = async () => {
    await performRead(items.filter(item=>!item.isRead).map(item=>item.id),{kind:'all'},()=>api.notifications.markAllRead());
  };

  const filterOptions: {key:NotificationFilter;label:string;count:number}[] = [
    {key:'all',label:t('All','Semua'),count:counts?.total??items.length},
    {key:'unread',label:t('Unread','Belum dibaca'),count:unread},
    {key:'priority',label:t('Priority','Prioritas'),count:priority}
  ];
  const groupLabels = {today:t('Today','Hari ini'),yesterday:t('Yesterday','Kemarin'),earlier:t('Earlier','Sebelumnya'),undated:t('Date not recorded','Tanggal tidak tercatat')};
  const categoryLabel = (category:NotificationCategory) => ({
    lead:t('Inbox','Inbox'),finance:t('Finance','Finance'),approval:t('Approval','Persetujuan'),project:t('Projects','Projects'),system:t('System','Sistem'),other:t('Other','Lainnya')
  })[category];
  const severityLabel = (severity:NotificationItem['severity']) => ({
    info:t('Info','Info'),warning:t('Warning','Peringatan'),danger:t('Urgent','Mendesak'),critical:t('Critical','Kritis')
  })[severity];
  const titleOf = (item:NotificationItem) => item.title || t('Notification','Notifikasi');
  const emptyTitle = error ? t('No matching notifications in the last loaded feed','Tidak ada notifikasi yang sesuai di daftar terakhir') : filter==='unread' ? t('You’re all caught up','Semua sudah dibaca') : filter==='priority' ? t('No priority notifications','Tidak ada notifikasi prioritas') : t('No notifications.','Belum ada notifikasi.');
  const emptyDescription = error ? t('Reconnecting automatically to current updates.','Menyambungkan ulang secara otomatis.') : filter==='unread' ? t('No unread notifications in your loaded feed.','Tidak ada notifikasi belum dibaca dalam daftar ini.') : filter==='priority' ? t('Warnings and urgent updates will appear here.','Peringatan dan pembaruan mendesak akan muncul di sini.') : t('Updates sent to your workspace will appear here.','Pembaruan untuk workspace Anda akan muncul di sini.');

  return <div className="ams-notification-trigger-wrap">
    <Button ref={triggerRef} type="button" variant="ghost" onClick={()=>setOpen(value=>!value)}
      aria-label={t('Notifications','Notifikasi')+(!error && hasLoaded && unread>0 ? ': '+unread+' '+t('unread','belum dibaca') : '')}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open?'ams-notification-menu':undefined}
      icon={<Bell size={18} aria-hidden="true"/>} className={'ams-notification-trigger h-9 w-9 p-0'+(open?' is-open':'')}/>
    {!error && unread > 0 && (
      <span className="ams-notification-badge" aria-hidden="true">{unread>99?'99+':unread}</span>
    )}

    <DropdownPortal open={open} anchorRef={triggerRef} onClose={()=>setOpen(false)} align="right" offset={8} stableGeometry
      className="ams-notification-surface ams-notification-center-popover">
      <section id="ams-notification-menu" className="ams-notification-center" role="dialog" aria-labelledby="ams-notification-title">
        <header className="ams-notification-header">
          <div className="ams-notification-heading">
            <h2 id="ams-notification-title">{t('Notifications','Notifikasi')}</h2>
            <p>{error ? t('Source unavailable','Sumber tidak tersedia') : !hasLoaded ? t('Loading updates…','Memuat pembaruan…') : unread>0 ? unread+' '+t('unread notifications','notifikasi belum dibaca') : t('You’re up to date','Tidak ada pesan belum dibaca')}</p>
          </div>
          <Button type="button" variant="ghost" icon={<X size={17}/>} onClick={closePanel} aria-label={t('Close notifications','Tutup notifikasi')} className="ams-notification-icon-action"/>
        </header>

        <div className="ams-notification-toolbar">
          <div role="group" aria-label={t('Notification filters','Filter notifikasi')} className="ams-notification-tabs">
            {filterOptions.map(option=><button key={option.key} ref={option.key==='all'?firstFilterRef:undefined} type="button" aria-pressed={filter===option.key}
              className={'ams-notification-tab'+(filter===option.key?' is-active':'')} onClick={()=>changeFilter(option.key)}>
              <span>{option.label}</span>{hasLoaded && !error && option.key!=='all' && option.count>0 && <span className="ams-notification-tab-count">{option.count}</span>}
            </button>)}
          </div>
          <Button type="button" variant="ghost" icon={<CheckCheck size={16}/>} className="ams-notification-mark-all" title={t('Mark all accessible notifications as read','Tandai semua notifikasi yang dapat diakses sebagai dibaca')} aria-label={t('Mark all read','Tandai semua dibaca')} loading={pending?.kind==='all'} disabled={writeDisabled || unread===0} onClick={()=>void markAllRead()}>{t('Mark all read','Tandai semua')}</Button>
        </div>

        {actionMessage && <div className="ams-notification-message" role="status"><AlertCircle size={15}/><span>{actionMessage}</span></div>}
        {error && hasLoaded && <div className="ams-notification-message" role="status"><AlertCircle size={15}/><span>{t('Showing last loaded notifications. Refresh failed.','Menampilkan notifikasi terakhir. Muat ulang gagal.')}</span></div>}

        <div ref={listRef} className="ams-notification-list" aria-busy={loading} aria-label={t('Notification feed','Daftar notifikasi')}>
          {loading && !hasLoaded ? (
            <div aria-label={t('Loading notifications','Memuat notifikasi')} role="status" className="ams-notification-skeletons">
              {Array.from({length:3}).map((_,index)=><div key={index} className="ams-notification-skeleton-row"><Skeleton className="h-9 w-9 rounded-control shrink-0"/><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3 w-2/5"/><Skeleton className="h-3 w-full"/><Skeleton className="h-2.5 w-1/3"/></div></div>)}
            </div>
          ) : error && !hasLoaded ? (
            <div className="ams-notification-state" role="status">
              <span className="ams-notification-state-icon is-error"><AlertCircle size={21}/></span>
              <h3>{error}</h3><p>{t('Retry to retrieve your notifications.','Coba lagi untuk memuat notifikasi Anda.')}</p>
            </div>
          ) : filtered.length===0 ? (
            <div className="ams-notification-state" role="status">
              <span className="ams-notification-state-icon">{filter==='priority'?<AlertCircle size={21}/>:filter==='unread'?<CheckCheck size={21}/>:<BellOff size={21}/>}</span>
              <h3>{emptyTitle}</h3><p>{emptyDescription}</p>
              {filter!=='all' && items.length>0 && <Button type="button" variant="secondary" onClick={()=>changeFilter('all')}>{t('View all notifications','Lihat semua notifikasi')}</Button>}
            </div>
          ) : dateGroups.map(group=>(
            <section key={group.key} aria-label={groupLabels[group.key]} className="ams-notification-date-group">
              <h3>{groupLabels[group.key]}</h3>
              <div role="list">{group.items.map(item=>{
                const Icon = categoryIcons[item.category];
                const destination = notificationDestination(item.linkUrl,role);
                const isExpanded = expanded.has(item.id);
                const longMessage = item.message.length>180;
                return <article role="listitem" key={item.id} className={'ams-notification-item'+(!item.isRead?' is-unread':'')}>
                  <span aria-hidden="true" className="ams-notification-type-icon" data-category={item.category}><Icon size={18}/></span>
                  <div className="ams-notification-copy">
                    <div className="ams-notification-item-heading">
                      <h4>{titleOf(item)}</h4>
                      {!item.isRead && <><span className="ams-notification-unread-dot" aria-hidden="true"/><span className="sr-only">{t('Unread','Belum dibaca')}</span></>}
                    </div>
                    {item.message && <p className={'ams-notification-description'+(longMessage&&!isExpanded?' is-clamped':'')}>{item.message}</p>}
                    {longMessage && <button type="button" className="ams-notification-text-action" aria-expanded={isExpanded} onClick={()=>setExpanded(previous=>{const next=new Set(previous);if(next.has(item.id))next.delete(item.id);else next.add(item.id);return next;})}>{isExpanded?t('Show less','Tampilkan lebih sedikit'):t('Read more','Baca selengkapnya')}</button>}
                    <div className="ams-notification-meta">
                      <span>{categoryLabel(item.category)}</span><span className="ams-notification-meta-separator" aria-hidden="true"/>
                      {item.createdAt ? <time dateTime={item.createdAt}>{formatNotificationTime(item.createdAt,language,now)}</time>:<span>{formatNotificationTime(null,language,now)}</span>}
                      {isPriorityNotification(item) && <span className="ams-notification-severity" data-severity={item.severity}>{severityLabel(item.severity)}</span>}
                    </div>
                  </div>
                  <div className="ams-notification-row-actions">
                    {!item.isRead ? <Button type="button" variant="ghost" icon={<Check size={16}/>} className="ams-notification-icon-action ams-notification-read-action"
                      aria-label={t('Mark as read','Tandai dibaca')+': '+titleOf(item)} title={t('Mark as read','Tandai dibaca')} disabled={writeDisabled} loading={pending?.kind==='one'&&pending.id===item.id} onClick={()=>void markRead(item.id)}/> : <span className="sr-only">{t('Read','Sudah dibaca')}</span>}
                    {destination && <Link className="ams-notification-icon-action ams-notification-link" to={destination} onClick={()=>setOpen(false)} aria-label={t('Open workspace','Buka workspace')+': '+titleOf(item)} title={t('Open workspace','Buka workspace')}><ArrowUpRight size={16} aria-hidden="true"/></Link>}
                  </div>
                </article>;
              })}</div>
            </section>
          ))}
        </div>

        {hasLoaded && <footer className="ams-notification-footer">
          <span>{error?t('Last loaded feed','Daftar terakhir'):visible.length+' / '+filtered.length+' '+t('loaded','dimuat')} · WIB</span>
          {(visible.length<filtered.length||nextCursor) && <Button type="button" variant="secondary" className="ams-notification-load-more" disabled={loading||Boolean(pending)} onClick={()=>void loadMore()}>{t('Load more','Muat lagi')}</Button>}
        </footer>}
      </section>
    </DropdownPortal>
  </div>;
};
