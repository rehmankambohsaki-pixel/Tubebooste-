import React, { useState } from 'react';
import { Check, FileText, Globe, LogOut, Shield, Smartphone, User } from 'lucide-react';
import { updateUserProfile } from '../../services/authService';
import { SUPPORTED_LANGUAGES, type UserAccount } from '../../types';
import { LegalModal } from '../LegalModal';
import { PWAInstallButton } from '../PWAInstallButton';

interface ProfileScreenProps {
  user: UserAccount;
  onUserUpdated: (updated: UserAccount) => void;
  onLogout: () => Promise<void> | void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  user,
  onUserUpdated,
  onLogout,
}) => {
  const [fullName, setFullName] = useState(user.fullName);
  const [username, setUsername] = useState(user.username);
  const [defaultLanguage, setDefaultLanguage] = useState(user.defaultLanguage || 'English');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  const initials =
    user.fullName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'TB';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await updateUserProfile(user.id, {
        fullName,
        username,
        defaultLanguage,
      });
      onUserUpdated(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Profile &amp; Settings
        </h1>
        <p className="text-sm text-slate-300 mt-1">
          Manage your creator identity, default AI language, cloud sync status, and legal terms.
        </p>
      </div>

      {/* Account Summary Card */}
      <div className="glass-panel rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.fullName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-white/15 shadow-lg shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-rose-500 flex items-center justify-center font-display text-lg font-bold text-white shadow-lg shrink-0">
              {initials}
            </div>
          )}
          <div>
            <h2 className="text-lg font-semibold text-white">{user.fullName}</h2>
            <p className="text-xs text-slate-300">
              @{user.username} <span aria-hidden="true">·</span> {user.email}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {user.emailVerified ? 'Verified Firebase account' : 'Email verification sent — check inbox'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onLogout()}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>Log out</span>
        </button>
      </div>

      {/* Preferences Form */}
      <form onSubmit={handleSave} className="glass-panel rounded-3xl p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <User className="w-4 h-4 text-violet-300" />
          <span>Creator Preferences</span>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Full name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="glass-input w-full min-h-[44px] rounded-xl px-3.5 text-sm text-white"
            />
          </div>

          <div>
            <label htmlFor="profile-username" className="block text-xs font-medium text-slate-300 mb-1.5">
              Username
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">@</span>
              <input
                id="profile-username"
                type="text"
                maxLength={60}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="glass-input w-full min-h-[44px] rounded-xl pl-8 pr-3.5 text-sm text-white"
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="profile-lang" className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5">
            <Globe className="w-3.5 h-3.5 text-violet-300" />
            <span>Default AI output language</span>
          </label>
          <select
            id="profile-lang"
            value={defaultLanguage}
            onChange={(e) => setDefaultLanguage(e.target.value)}
            className="glass-input w-full sm:w-72 min-h-[44px] rounded-xl px-3.5 text-sm text-white bg-[#0b0e20]"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value} className="bg-[#0b0e20] text-white">
                {lang.label} ({lang.native})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
              <Check className="w-4 h-4" />
              Saved to Firebase
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-rose-500 hover:brightness-110 text-white text-sm font-semibold transition-all disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Install PWA & Legal */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="glass-panel rounded-3xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Smartphone className="w-4 h-4 text-violet-300" />
            <span>Install App</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Install TubeBoost directly to your home screen or desktop for full-screen standalone launch and instant access.
          </p>
          <PWAInstallButton variant="card" />
        </div>

        <div className="glass-panel rounded-3xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="w-4 h-4 text-violet-300" />
            <span>Legal &amp; Privacy</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Review how TubeBoost handles your Firebase cloud account storage and AI processing requests.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-violet-300" />
              <span>Terms &amp; Conditions</span>
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5 text-violet-300" />
              <span>Privacy Policy</span>
            </button>
          </div>
        </div>
      </div>

      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
};
