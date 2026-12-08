import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Briefcase,
  CheckCircle2,
  Edit3,
  Globe,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { authApi, extractApiError } from '@/services/api';
import { useAppStore } from '@/store/useAppStore';
import { Card, ErrorBanner, LoadingState } from '@/components/common/UIPrimitives';
import { formatDate } from '@/utils/format';

export function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setUser, clearAuth } = useAppStore();

  const profileQuery = useQuery({
    queryKey: ['full-profile'],
    queryFn: () => authApi.profile(),
  });

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [githubUsername, setGithubUsername] = useState('');
  const [website, setWebsite] = useState('');
  const [bio, setBio] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('Intermediate');
  const [skills, setSkills] = useState<string[]>([]);
  const [newSkill, setNewSkill] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (profileQuery.data?.user) {
      const u = profileQuery.data.user;
      const prefs = (u.preferences_json || {}) as Record<string, any>;
      setFullName(u.full_name || '');
      setUsername(u.username || '');
      setJobTitle(String(prefs.job_title || ''));
      setCompany(String(prefs.company || ''));
      setLocation(String(prefs.location || ''));
      setGithubUsername(String(prefs.github_username || ''));
      setWebsite(String(prefs.website || ''));
      setBio(String(prefs.bio || ''));
      setExperienceLevel(String(prefs.experience_level || 'Intermediate'));
      setSkills(Array.isArray(prefs.skills) ? prefs.skills.map(String) : []);
    }
  }, [profileQuery.data]);

  const updateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof authApi.updateMe>[0]) => authApi.updateMe(payload),
    onSuccess: (updatedUser) => {
      setUser(updatedUser);
      setEditing(false);
      setSaveNotice('Profile updated successfully.');
      queryClient.invalidateQueries({ queryKey: ['full-profile'] });
    },
  });

  const deleteFieldMutation = useMutation({
    mutationFn: (key: string) => authApi.updateMe({ delete_preference_keys: [key] }),
    onSuccess: (updatedUser) => {
      setUser(updatedUser);
      queryClient.invalidateQueries({ queryKey: ['full-profile'] });
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: (password: string) => authApi.deleteMe(password),
    onSuccess: () => {
      clearAuth();
      navigate('/login', { replace: true });
    },
    onError: (err) => setDeleteError(extractApiError(err)),
  });

  if (profileQuery.isLoading) return <LoadingState label="Loading developer profile..." />;
  if (profileQuery.error) return <ErrorBanner message={extractApiError(profileQuery.error)} />;

  const { user, stats, recent_activity } = profileQuery.data!;
  const prefs = (user.preferences_json || {}) as Record<string, any>;
  const initials = (user.full_name || user.username || 'RP')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleAddSkill = () => {
    const cleaned = newSkill.trim();
    if (!cleaned || skills.includes(cleaned)) return;
    const updated = [...skills, cleaned];
    setSkills(updated);
    setNewSkill('');
    if (!editing) {
      updateMutation.mutate({ preferences_json: { skills: updated } });
    }
  };

  const handleRemoveSkill = (skill: string) => {
    const updated = skills.filter((s) => s !== skill);
    setSkills(updated);
    if (!editing) {
      updateMutation.mutate({ preferences_json: { skills: updated } });
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setSaveNotice(null);
    updateMutation.mutate({
      full_name: fullName,
      username,
      preferences_json: {
        job_title: jobTitle.trim(),
        company: company.trim(),
        location: location.trim(),
        github_username: githubUsername.trim(),
        website: website.trim(),
        bio: bio.trim(),
        experience_level: experienceLevel,
        skills,
      },
    });
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Developer Profile</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            View, modify, add skills/details, or delete profile information and account data.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setSaveNotice(null);
              setEditing(!editing);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{editing ? 'Cancel Editing' : 'Edit Profile'}</span>
          </button>
          <button
            onClick={() => {
              setDeleteError(null);
              setShowDeleteModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Account</span>
          </button>
        </div>
      </div>

      {updateMutation.error && <ErrorBanner message={extractApiError(updateMutation.error)} />}
      {saveNotice && (
        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 p-3 rounded-lg">
          <CheckCircle2 className="w-4 h-4" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* Header Summary Card */}
      <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-xl font-bold shrink-0 shadow-sm">
            {initials || <UserIcon className="w-7 h-7" />}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold">{user.full_name || user.username}</h2>
              <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 capitalize">
                {user.role}
              </span>
              <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                {user.is_active ? 'Active' : 'Disabled'}
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              @{user.username} • {user.email}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
              {prefs.job_title && (
                <span className="inline-flex items-center gap-1">
                  <Briefcase className="w-3.5 h-3.5" />
                  {prefs.job_title}
                  {prefs.company ? ` @ ${prefs.company}` : ''}
                </span>
              )}
              {prefs.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {prefs.location}
                </span>
              )}
              {prefs.github_username && (
                <span className="inline-flex items-center gap-1 font-mono">
                  github.com/{prefs.github_username}
                </span>
              )}
              {prefs.website && (
                <span className="inline-flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" />
                  {prefs.website}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
          <p>Member since</p>
          <p className="font-semibold text-slate-800 dark:text-slate-200">{formatDate(user.created_at)}</p>
        </div>
      </Card>

      {/* Edit / Modify Form */}
      {editing && (
        <Card className="p-6 space-y-4">
          <h3 className="text-sm font-semibold border-b border-slate-200 dark:border-slate-800 pb-2">
            Modify Profile Details
          </h3>
          <form onSubmit={handleSaveProfile} className="grid sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Job Title / Role</label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g. Full-Stack Software Engineer"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Organization / University</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Acme Engineering"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Location</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Bengaluru, India"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">GitHub Username</label>
              <input
                type="text"
                value={githubUsername}
                onChange={(e) => setGithubUsername(e.target.value)}
                placeholder="e.g. darshanr123409-dev"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Portfolio / Website</label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://portfolio.dev"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Experience Level</label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              >
                <option value="Student">Student</option>
                <option value="Junior">Junior Developer</option>
                <option value="Intermediate">Intermediate Engineer</option>
                <option value="Senior">Senior / Tech Lead</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Developer Bio</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Describe your primary stack, interests, and engineering focus..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold inline-flex items-center gap-2"
              >
                {updateMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Profile</span>
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Account Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">Repositories</p>
          <p className="text-2xl font-bold mt-1">{stats.repositories_count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">Analyses Run</p>
          <p className="text-2xl font-bold mt-1">{stats.analyses_count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">AI Chat Threads</p>
          <p className="text-2xl font-bold mt-1">{stats.conversations_count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-600 dark:text-slate-400">Generated Docs</p>
          <p className="text-2xl font-bold mt-1">{stats.docs_count}</p>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {/* Bio, Details & Skills (Add / Delete) */}
        <Card className="p-5 space-y-4">
          <h3 className="text-sm font-semibold border-b border-slate-200 dark:border-slate-800 pb-2">
            Bio &amp; Technical Skills
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {prefs.bio || 'No bio added yet. Click "Edit Profile" to describe your stack and engineering focus.'}
          </p>

          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Optional Fields</p>
            <div className="space-y-1.5 text-xs">
              {[
                ['job_title', 'Job Title', prefs.job_title],
                ['company', 'Organization', prefs.company],
                ['location', 'Location', prefs.location],
                ['github_username', 'GitHub Handle', prefs.github_username],
                ['website', 'Website', prefs.website],
              ].map(([key, label, val]) => (
                <div
                  key={String(key)}
                  className="flex items-center justify-between py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <span>
                    <span className="text-slate-500 dark:text-slate-400">{label}:</span>{' '}
                    <span className="font-medium">{val ? String(val) : 'Not set'}</span>
                  </span>
                  {val && (
                    <button
                      onClick={() => deleteFieldMutation.mutate(String(key))}
                      className="text-slate-400 hover:text-rose-500"
                      title={`Delete ${label}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Skills &amp; Languages</p>
            <div className="flex flex-wrap gap-1.5">
              {skills.length === 0 ? (
                <span className="text-xs text-slate-500">No skills added yet.</span>
              ) : (
                skills.map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30"
                  >
                    <span>{skill}</span>
                    <button
                      onClick={() => handleRemoveSkill(skill)}
                      className="hover:text-rose-500"
                      aria-label={`Remove ${skill}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSkill();
                  }
                }}
                placeholder="Add skill (e.g. Python, React, FastAPI)"
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-xs"
              />
              <button
                type="button"
                onClick={handleAddSkill}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </Card>

        {/* Recent Account Activity */}
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold border-b border-slate-200 dark:border-slate-800 pb-2 flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Recent Account Activity</span>
          </h3>
          {recent_activity.length === 0 ? (
            <p className="text-xs text-slate-500">No recent activity recorded.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recent_activity.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-mono font-medium">{item.action}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.resource_type}
                      {item.resource_id ? ` • ${item.resource_id.slice(0, 8)}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatDate(item.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Delete Account Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <Card className="w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-rose-600 dark:text-rose-400">Delete Account Permanently</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This removes your user profile, repositories, analyses, chat history, and generated documentation. Enter your
              password to confirm.
            </p>
            {deleteError && <ErrorBanner message={deleteError} />}
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Confirm current password"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                disabled={deleteAccountMutation.isPending || !deletePassword}
                onClick={() => deleteAccountMutation.mutate(deletePassword)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {deleteAccountMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
