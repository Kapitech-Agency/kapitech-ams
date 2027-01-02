import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Save, Trash2 } from '../../lib/untitled-ui-icon-bridge';
import { Drawer } from '../ui/Drawer';
import Button from '../ui/Button';
import { Modal } from '../ui/Modal';
import { AccountProfileSummary, AccountProfileSection, AccountDataRows } from './AccountProfileWorkspace';
import { api, type OwnProfileView } from '../../lib/apiClient';
import { getAdminSession } from '../../lib/adminAuth';

interface UserProfileSettingsModalProps {
  open: boolean;
  onClose: () => void;
  displayName: string;
  title: string;
  slug?: string;
}

const MAX_PHOTO_BYTES = 1_500_000;

// Decode locally and re-encode a small PNG. The server separately verifies
// and strips every ancillary chunk; selected file bytes are never uploaded.
const readImage = async(file:File)=>{
  const bitmap=await createImageBitmap(file);
  try{
    if(!bitmap.width||!bitmap.height||bitmap.width>8192||bitmap.height>8192)throw new Error('Choose a photo with dimensions up to 8192 pixels.');
    const scale=Math.min(1,256/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');if(!context)throw new Error('Photo processing unavailable.');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/png');
    if(!data.startsWith('data:image/png;base64,')||data.length>400030)throw new Error('Processed photo is too large.');
    return data;
  }finally{bitmap.close();}
};


export const UserProfileSettingsModal: React.FC<UserProfileSettingsModalProps> = ({
  open,
  onClose,
  displayName,
  title,
  slug = 'profile-edit'
}) => {
  const session = getAdminSession();
  const user = session?.user;

  const [name, setName] = useState(displayName);
  const [bio, setBio] = useState('');
  const [personalEmail, setPersonalEmail] = useState('');
  const [additionalPhone, setAdditionalPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [shareAvatar,setShareAvatar]=useState(false);
  const [profileVersion,setProfileVersion]=useState<number|null>(null);
  const [loadingProfile,setLoadingProfile]=useState(true);
  const [loadError,setLoadError]=useState('');
  const [loadAttempt,setLoadAttempt]=useState(0);
  const [readingPhoto,setReadingPhoto]=useState(false);
  const photoSequence=useRef(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ success: boolean; message: string } | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const [initialDraft, setInitialDraft] = useState({
    name: displayName,
    bio: '',
    personalEmail: '',
    additionalPhone: '',
    avatarUrl: null as string | null,
    shareAvatar:false
  });

  function applyProfile(profile:OwnProfileView){
    const next={name:profile.displayName,bio:profile.bio,personalEmail:profile.personalEmail,additionalPhone:profile.additionalPhone,avatarUrl:profile.avatarUrl,shareAvatar:profile.shareAvatar};
    setName(next.name);setBio(next.bio);setPersonalEmail(next.personalEmail);setAdditionalPhone(next.additionalPhone);setAvatarUrl(next.avatarUrl);setShareAvatar(next.shareAvatar);
    setProfileVersion(profile.version);setInitialDraft(next);
  }
  useEffect(() => {
    if(!open)return;
    let active=true;++photoSequence.current;setReadingPhoto(false);
    setProfileVersion(null);setLoadingProfile(true);setLoadError('');setStatus(null);setPhotoError(null);setEmailError(null);setDiscardOpen(false);
    // Clear any previous account's draft before loading the authenticated source.
    const empty={name:displayName,bio:'',personalEmail:'',additionalPhone:'',avatarUrl:null,shareAvatar:false};
    setName(empty.name);setBio('');setPersonalEmail('');setAdditionalPhone('');setAvatarUrl(null);setShareAvatar(false);setInitialDraft(empty);
    void api.auth.profile().then(result=>{
      if(!active)return;
      if(result.success&&result.data?.profile)applyProfile(result.data.profile);
      else setLoadError(result.error||'Profile data unavailable.');
    }).finally(()=>{if(active)setLoadingProfile(false)});
    return()=>{active=false;++photoSequence.current};
    // The profile source is read only on opening, account change or explicit retry.
  },[open,user?.id,loadAttempt]);

  const companyEmail = user?.email || '';
  const primaryPhone = ''; // No verified company-phone source in the account contract.

  const currentDraft = useMemo(() => ({
    name,
    bio,
    personalEmail,
    additionalPhone,
    avatarUrl,shareAvatar
  }), [name, bio, personalEmail, additionalPhone, avatarUrl,shareAvatar]);
  const isDirty = JSON.stringify(currentDraft) !== JSON.stringify(initialDraft);
  const nameValid = Boolean(name.trim())&&name.trim().length<=160;
  const locked=saving||loadingProfile||profileVersion===null||readingPhoto;
  const emailValid = !personalEmail.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalEmail.trim());

  useEffect(() => {
    if (isDirty && status?.success) setStatus(null);
  }, [isDirty, status?.success]);

  const removePhoto = () => {
    if (locked) return;
    setAvatarUrl(null);setShareAvatar(false);
    setPhotoError(null);
  };

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    if (!['image/png','image/jpeg'].includes(file.type)) {
      setPhotoError('Choose a PNG or JPEG image.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('Profile photo must be 1.5 MB or smaller.');
      event.target.value = '';
      return;
    }

    const sequence=++photoSequence.current;setReadingPhoto(true);
    try {const image=await readImage(file);if(sequence===photoSequence.current)setAvatarUrl(image);}
    catch(error){if(sequence===photoSequence.current)setPhotoError(error instanceof Error?error.message:'Unable to load the selected image.');}
    finally{if(sequence===photoSequence.current)setReadingPhoto(false);event.target.value='';}
  };

  const handleSave = async () => {
    if (!user?.id || !isDirty || locked || profileVersion===null) return;
    if (!name.trim()) {
      setStatus({ success: false, message: 'Full name is required.' });
      return;
    }
    if (!emailValid) {
      setEmailError('Enter a valid personal email address.');
      return;
    }
    setSaving(true);
    setStatus(null);

    try {
      const avatarAction=avatarUrl===initialDraft.avatarUrl?'keep':avatarUrl?'replace':'remove';
      const response=await api.auth.saveProfile({version:profileVersion,displayName:name.trim(),bio:bio.trim(),personalEmail:personalEmail.trim(),additionalPhone:additionalPhone.trim(),shareAvatar:Boolean(avatarUrl&&shareAvatar),avatarAction,...(avatarAction==='replace'?{avatarData:avatarUrl!}:{})});
      if(!response.success||!response.data?.profile){
        setStatus({success:false,message:response.error||'Profile settings could not be saved.'});return;
      }
      const saved=response.data.profile;
      if(getAdminSession()?.user.id!==user.id)return;
      applyProfile(saved);
      window.dispatchEvent(new CustomEvent('kapitech_profile_updated',{detail:{userId:user.id,name:saved.displayName,avatarUrl:saved.avatarUrl,bio:saved.bio,personalEmail:saved.personalEmail,additionalPhone:saved.additionalPhone}}));
      setStatus({
        success: true,
        message: 'Profile settings saved.'
      });
    } catch (error) {
      setStatus({
        success: false,
        message: error instanceof Error ? error.message : 'Profile settings could not be saved.'
      });
    } finally {
      setSaving(false);
    }
  };

  const requestClose = () => {
    if (saving||readingPhoto) return;
    if (isDirty) { setDiscardOpen(true); return; }
    onClose();
  };

  const cancelChanges = requestClose;
  const discardChanges = () => {
    setDiscardOpen(false);
    onClose();
  };

  return (
    <>
    <Drawer
      open={open}
      onClose={requestClose}
      closeOnOutsideClick={!isDirty && !saving}
      size="xl"
      initialFocusRef={nameInputRef}
      slug={slug}
      title="Edit profile"
      description={isDirty ? 'Unsaved changes. Save your profile or discard the changes.' : 'Manage your profile and optional personal contact information.'}
      footer={(
        <>
          {status && <div className={`ams-account-footer-status ams-account-footer-status--${status.success ? 'success' : 'error'}`} role={status.success ? 'status' : 'alert'}>{status.message}</div>}
          <Button type="button" variant="secondary" slug={slug + '-cancel'} onClick={cancelChanges} disabled={saving||readingPhoto}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={saving}
            disabled={locked || !isDirty || !nameValid || !emailValid || !user?.id}
            slug={slug + '-save'}
            icon={<Save size={14} />}
            onClick={() => void handleSave()}
          >
            Save changes
          </Button>
        </>
      )}
    >
      <div className="ams-account-workspace" data-ams-feature-slug={slug}>
        {loadingProfile&&<p role="status" className="text-sm text-muted">Loading your saved profile…</p>}
        {loadError&&<div className="ams-account-feedback ams-account-feedback--error" role="alert">{loadError} <Button type="button" variant="secondary" onClick={()=>setLoadAttempt(n=>n+1)}>Retry</Button></div>}
        <AccountProfileSummary name={name} avatarUrl={avatarUrl} role={title}>
          <label className="ams-account-photo-button" data-ams-focus-owner="compound">
            <Camera size={15} aria-hidden="true"/>
            Change photo
            <input type="file" accept="image/png,image/jpeg" className="sr-only" aria-label="Change profile photo" disabled={locked} onChange={handlePhotoChange} />
          </label>
          {avatarUrl && <Button type="button" variant="secondary" slug={slug + '-remove-photo'} icon={<Trash2 size={14} />} onClick={removePhoto} disabled={locked}>Remove photo</Button>}
          <small className="ams-account-photo-hint">PNG or JPEG, maximum 1.5 MB. Processed locally to a small profile photo.</small>
        </AccountProfileSummary>
        {avatarUrl&&<label className="flex items-start gap-2 rounded-control border border-line bg-bg p-3 text-xs text-muted"><input type="checkbox" checked={shareAvatar} disabled={locked} onChange={e=>setShareAvatar(e.target.checked)}/><span>Share my profile photo with authorized project and team coordinators. Personal contact details and bio stay private.</span></label>}
        {photoError && <div className="ams-account-feedback ams-account-feedback--error" role="alert">{photoError}</div>}
        <AccountProfileSection title="Personal details" description="Your display name and private professional bio. Your company-managed account identity is not changed.">
          <div className="ams-account-fields">
            <div className="ams-account-field">
              <label htmlFor={slug + '-name'}>Display name <small>(required)</small></label>
              <input id={slug + '-name'} ref={nameInputRef} value={name} onChange={(event) => setName(event.target.value)}
                required maxLength={160} autoComplete="name" disabled={locked} aria-invalid={!nameValid || undefined}
                aria-describedby={!nameValid ? slug + '-name-error' : undefined}/>
              {!nameValid && <small id={slug + '-name-error'} className="ams-account-field__error">Enter your display name.</small>}
            </div>
            <div className="ams-account-field">
              <label htmlFor={slug + '-bio'}>Professional bio <small>(optional)</small></label>
              <textarea id={slug + '-bio'} rows={4} value={bio} onChange={(event) => setBio(event.target.value)}
                placeholder="A short introduction to your professional work." maxLength={500} disabled={locked}
                aria-describedby={slug + '-bio-help'} />
              <div className="ams-account-field__meta">
                <small id={slug + '-bio-help'} className="ams-account-field__help">Keep it relevant to your work at Kapitech.</small>
                <small className="ams-account-field__help">{bio.length}/500</small>
              </div>
            </div>
          </div>
        </AccountProfileSection>
        <AccountProfileSection title="Personal contact" description="Optional contact information, separate from the company-managed account.">
          <div className="ams-account-fields">
            <div className="ams-account-field">
              <label htmlFor={slug + '-email'}>Personal email <small>(optional)</small></label>
              <input id={slug + '-email'} value={personalEmail} onChange={(event) => { setPersonalEmail(event.target.value); setEmailError(null); }}
                type="email" maxLength={254} autoComplete="email" placeholder="name@example.com" disabled={locked}
                aria-invalid={!emailValid || undefined} aria-describedby={slug + '-email-help'} />
              <small id={slug + '-email-help'} className={!emailValid || emailError ? 'ams-account-field__error' : ''}>
                {emailError || (!emailValid ? 'Enter a valid email address.' : 'Use an email address you can access.')}
              </small>
            </div>
            <div className="ams-account-field">
              <label htmlFor={slug + '-phone'}>Additional phone <small>(optional)</small></label>
              <input id={slug + '-phone'} value={additionalPhone} onChange={(event) => setAdditionalPhone(event.target.value)}
                type="tel" maxLength={40} inputMode="tel" autoComplete="tel" placeholder="+62 …" disabled={locked}
                aria-describedby={slug + '-phone-help'} />
              <small id={slug + '-phone-help'}>Include the country code where relevant.</small>
            </div>
          </div>
        </AccountProfileSection>
        <AccountProfileSection title="Company-managed account" description="These fields are read-only here. Access is managed by Kapitech.">
          <AccountDataRows rows={[
            { label: 'Username', value: user?.username },
            { label: 'Role', value: title },
            { label: 'Division', value: user?.division },
            { label: 'Company email', value: companyEmail },
            { label: 'Primary phone', value: primaryPhone },
          ]} />
        </AccountProfileSection>
      </div>
    </Drawer>
    <Modal open={open && discardOpen} onClose={() => setDiscardOpen(false)} size="sm"
      title="Discard unsaved changes?" description="Your profile changes have not been saved." dialogClassName="ams-account-discard" initialFocusRef={keepEditingRef}
      footer={<><Button ref={keepEditingRef} type="button" variant="secondary" onClick={() => setDiscardOpen(false)}>Keep editing</Button><Button type="button" variant="destructive" onClick={discardChanges}>Discard changes</Button></>}>
      <p className="text-sm text-muted">Discarding will leave your saved profile unchanged.</p>
    </Modal>
    </>
  );
};

export default UserProfileSettingsModal;
