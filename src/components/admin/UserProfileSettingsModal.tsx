import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Save, Trash2 } from '../../lib/untitled-ui-icon-bridge';
import { Drawer } from '../ui/Drawer';
import Button from '../ui/Button';
import { Modal } from '../ui/Modal';
import { AccountProfileSummary, AccountProfileSection, AccountDataRows } from './AccountProfileWorkspace';
import { api } from '../../lib/apiClient';
import { cacheAdminSession, getAdminSession } from '../../lib/adminAuth';

interface UserProfileSettingsModalProps {
  open: boolean;
  onClose: () => void;
  displayName: string;
  title: string;
  slug?: string;
}

const MAX_PHOTO_BYTES = 1_500_000;

const readImage = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('Unable to read the selected image.'));
  reader.onload = () => resolve(String(reader.result || ''));
  reader.readAsDataURL(file);
});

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
    avatarUrl: null as string | null
  });

  useEffect(() => {
    if (!open) return;
    const nextDraft = {
      name: String((user as any)?.profileDisplayName || displayName),
      bio: String((user as any)?.bio || ''),
      personalEmail: String((user as any)?.personalEmail || ''),
      additionalPhone: String((user as any)?.additionalPhone || ''),
      avatarUrl: (user as any)?.avatarUrl || null
    };
    setName(nextDraft.name);
    setBio(nextDraft.bio);
    setPersonalEmail(nextDraft.personalEmail);
    setAdditionalPhone(nextDraft.additionalPhone);
    setAvatarUrl(nextDraft.avatarUrl);
    setInitialDraft(nextDraft);
    setPhotoError(null);
    setEmailError(null);
    setDiscardOpen(false);
    setStatus(null);
  // Rehydrate a draft only when the editor opens or the account changes. A
  // successful save updates displayName in the shell; that must not reset the
  // saved feedback or overwrite a newly edited draft while this drawer is open.
  }, [open, user?.id]);

  const companyEmail = user?.email || '';
  const primaryPhone = String((user as any)?.phone || '');

  const currentDraft = useMemo(() => ({
    name,
    bio,
    personalEmail,
    additionalPhone,
    avatarUrl
  }), [name, bio, personalEmail, additionalPhone, avatarUrl]);
  const isDirty = JSON.stringify(currentDraft) !== JSON.stringify(initialDraft);
  const nameValid = Boolean(name.trim());
  const emailValid = !personalEmail.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalEmail.trim());

  useEffect(() => {
    if (isDirty && status?.success) setStatus(null);
  }, [isDirty, status?.success]);

  const removePhoto = () => {
    if (saving) return;
    setAvatarUrl(null);
    setPhotoError(null);
  };

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError('Choose an image file.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('Profile photo must be 1.5 MB or smaller.');
      event.target.value = '';
      return;
    }

    try {
      setAvatarUrl(await readImage(file));
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Unable to load the selected image.');
    }
  };

  const handleSave = async () => {
    if (!user?.id || !isDirty || saving) return;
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
      const payload = {
        name: name.trim() || displayName,
        bio: bio.trim(),
        personalEmail: personalEmail.trim(),
        additionalPhone: additionalPhone.trim(),
        avatarUrl: avatarUrl || null
      };

      const response = await api.auth.updateUser(user.id, payload);
      if (!response.success) {
        setStatus({
          success: false,
          message: response.error || 'Profile settings could not be saved.'
        });
        return;
      }

      const current = getAdminSession();
      if (current) {
        cacheAdminSession(
          {
            ...current.user,
            name: payload.name,
            profileDisplayName: payload.name,
            bio: payload.bio,
            personalEmail: payload.personalEmail,
            additionalPhone: payload.additionalPhone,
            avatarUrl: payload.avatarUrl || undefined
          } as typeof current.user,
          current.rememberMe
        );
        window.dispatchEvent(new CustomEvent('kapitech_profile_updated', {
          detail: { name: payload.name, avatarUrl: payload.avatarUrl || null, bio: payload.bio, personalEmail: payload.personalEmail, additionalPhone: payload.additionalPhone, phone: current.user.phone || '' }
        }));
      }

      setName(payload.name);
      setBio(payload.bio);
      setPersonalEmail(payload.personalEmail);
      setAdditionalPhone(payload.additionalPhone);
      setInitialDraft({
        name: payload.name,
        bio: payload.bio,
        personalEmail: payload.personalEmail,
        additionalPhone: payload.additionalPhone,
        avatarUrl: payload.avatarUrl
      });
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
    if (saving) return;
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
          <Button type="button" variant="secondary" slug={slug + '-cancel'} onClick={cancelChanges} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={saving}
            disabled={!isDirty || !nameValid || !emailValid || !user?.id}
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
        <AccountProfileSummary name={name} avatarUrl={avatarUrl} role={title}>
          <label className="ams-account-photo-button" data-ams-focus-owner="compound">
            <Camera size={15} aria-hidden="true"/>
            Change photo
            <input type="file" accept="image/*" className="sr-only" aria-label="Change profile photo" disabled={saving} onChange={handlePhotoChange} />
          </label>
          {avatarUrl && <Button type="button" variant="secondary" slug={slug + '-remove-photo'} icon={<Trash2 size={14} />} onClick={removePhoto} disabled={saving}>Remove photo</Button>}
          <small className="ams-account-photo-hint">Image file, maximum 1.5 MB.</small>
        </AccountProfileSummary>
        {photoError && <div className="ams-account-feedback ams-account-feedback--error" role="alert">{photoError}</div>}
        <AccountProfileSection title="Personal details" description="The name and professional bio associated with your AMS profile.">
          <div className="ams-account-fields">
            <div className="ams-account-field">
              <label htmlFor={slug + '-name'}>Full name <small>(required)</small></label>
              <input id={slug + '-name'} ref={nameInputRef} value={name} onChange={(event) => setName(event.target.value)}
                required autoComplete="name" disabled={saving} aria-invalid={!nameValid || undefined}
                aria-describedby={!nameValid ? slug + '-name-error' : undefined}/>
              {!nameValid && <small id={slug + '-name-error'} className="ams-account-field__error">Enter your full name.</small>}
            </div>
            <div className="ams-account-field">
              <label htmlFor={slug + '-bio'}>Professional bio <small>(optional)</small></label>
              <textarea id={slug + '-bio'} rows={4} value={bio} onChange={(event) => setBio(event.target.value)}
                placeholder="A short introduction to your professional work." maxLength={500} disabled={saving}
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
                type="email" autoComplete="email" placeholder="name@example.com" disabled={saving}
                aria-invalid={!emailValid || undefined} aria-describedby={slug + '-email-help'} />
              <small id={slug + '-email-help'} className={!emailValid || emailError ? 'ams-account-field__error' : ''}>
                {emailError || (!emailValid ? 'Enter a valid email address.' : 'Use an email address you can access.')}
              </small>
            </div>
            <div className="ams-account-field">
              <label htmlFor={slug + '-phone'}>Additional phone <small>(optional)</small></label>
              <input id={slug + '-phone'} value={additionalPhone} onChange={(event) => setAdditionalPhone(event.target.value)}
                type="tel" inputMode="tel" autoComplete="tel" placeholder="+62 …" disabled={saving}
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
