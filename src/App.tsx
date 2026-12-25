/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - MAIN APP (SSO + 5-STEP WIZARD + GALLERY)
 * File: src/App.tsx
 */

import React, { useEffect, useState } from 'react';
import { AdminVideoLibrary } from './components/AdminVideoLibrary';
import { AnimationWizard } from './components/AnimationWizard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MyProjectsGallery } from './components/MyProjectsGallery';
import { Navbar } from './components/Navbar';
import { WelcomeAuthGate } from './components/WelcomeAuthGate';
import {
  fetchCreditBalance,
  fetchCurrentSsoSession,
  listProjects,
  logoutSsoSession,
  SessionExpiredError,
  validateSsoToken
} from './services/studioApi';
import {
  AnimationProject,
  CharacterBible,
  ProjectSceneRecord,
  QizaStudent
} from './types';

export default function App() {
  const [student, setStudent] = useState<QizaStudent | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<'wizard' | 'gallery' | 'admin'>('wizard');
  const [wizardResetKey, setWizardResetKey] = useState(0);

  // Active Project / Scene Continuity State
  const [activeProjectId, setActiveProjectId] = useState<string | undefined>(undefined);
  const [activeProjectTitle, setActiveProjectTitle] = useState('');
  const [existingScenes, setExistingScenes] = useState<ProjectSceneRecord[]>([]);
  const [totalCreditsSpent, setTotalCreditsSpent] = useState(0);
  const [sceneNumber, setSceneNumber] = useState(1);
  const [previousCharacterBible, setPreviousCharacterBible] =
    useState<CharacterBible>(null);

  // Projects Gallery State (PostgreSQL)
  const [projects, setProjects] = useState<AnimationProject[]>([]);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [projectsError, setProjectsError] = useState('');

  const loadStudentProjects = async () => {
    setIsLoadingProjects(true);
    setProjectsError('');
    try {
      const data = await listProjects();
      setProjects(data.projects || []);
      setStorageAvailable(data.storageAvailable);
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        handleSessionExpired(err.message);
        return;
      }
      setProjectsError(err?.message || 'Gagal memuat galeri karya.');
    } finally {
      setIsLoadingProjects(false);
    }
  };

  useEffect(() => {
    const bootstrapAuth = async () => {
      setIsCheckingAuth(true);
      setAuthError('');

      const pathName = window.location.pathname;
      const params = new URLSearchParams(window.location.search);
      const ssoToken = params.get('token');

      if (pathName.startsWith('/sso-callback')) {
        if (!ssoToken) {
          setAuthError('Tiket SSO dari Portal Kelas Qiza tidak ditemukan.');
          setIsCheckingAuth(false);
          return;
        }
        try {
          const res = await validateSsoToken(ssoToken);
          if (res.authenticated && res.student) {
            setStudent(res.student);
            window.history.replaceState({}, '', '/');
            await loadStudentProjects();
          } else {
            setAuthError(
              res.error || 'Validasi SSO gagal. Silakan masuk kembali lewat Kelas Qiza.'
            );
          }
        } catch (err: any) {
          setAuthError(
            err?.message || 'Tiket masuk sudah kedaluwarsa. Silakan masuk kembali lewat Kelas Qiza.'
          );
        } finally {
          setIsCheckingAuth(false);
        }
        return;
      }

      try {
        const res = await fetchCurrentSsoSession();
        if (res.authenticated && res.student) {
          setStudent(res.student);
          await loadStudentProjects();
        } else {
          setAuthError(res.error || '');
        }
      } catch (err: any) {
        setStudent(null);
        setAuthError(
          err instanceof SessionExpiredError
            ? err.message
            : 'Silakan masuk lewat Portal Kelas Qiza untuk mulai berkarya.'
        );
      } finally {
        setIsCheckingAuth(false);
      }
    };

    void bootstrapAuth();
  }, []);

  const handleSessionExpired = (message: string) => {
    setStudent(null);
    setAuthError(message);
  };

  const handleLogout = async () => {
    await logoutSsoSession();
    setStudent(null);
    setProjects([]);
    setAuthError('Kamu sudah keluar dari studio. Sampai jumpa di petualangan berikutnya!');
  };

  const handleProjectSaved = (saved: AnimationProject) => {
    setActiveProjectId(saved.id);
    setActiveProjectTitle(saved.title);
    setExistingScenes(Array.isArray(saved.scenes) ? saved.scenes : []);
    setTotalCreditsSpent(saved.credits_spent || 0);
    setProjects((prev) => {
      const filtered = prev.filter((p) => p.id !== saved.id);
      return [saved, ...filtered];
    });
    void fetchCreditBalance()
      .then(({ balance, isUnlimited }) => {
        setStudent((prev) =>
          prev
            ? {
                ...prev,
                credits: balance,
                isUnlimited: typeof isUnlimited === 'boolean' ? isUnlimited : prev.isUnlimited
              }
            : prev
        );
      })
      .catch(() => {});
  };

  const handleContinueNextScene = (nextBible: CharacterBible) => {
    setPreviousCharacterBible(nextBible);
    setSceneNumber((n) => n + 1);
  };

  const handleResetProjectSession = () => {
    setActiveProjectId(undefined);
    setActiveProjectTitle('');
    setExistingScenes([]);
    setTotalCreditsSpent(0);
    setSceneNumber(1);
    setPreviousCharacterBible(null);
  };

  const handleContinueExistingProject = (proj: AnimationProject) => {
    const scenes = Array.isArray(proj.scenes) ? proj.scenes : [];
    setActiveProjectId(proj.id);
    setActiveProjectTitle(proj.title);
    setExistingScenes(scenes);
    setTotalCreditsSpent(proj.credits_spent || 0);
    setSceneNumber(scenes.filter((s) => !s.isMergedEpisode).length + 1);

    let parsedBible: CharacterBible = proj.character_bible || null;
    if (typeof parsedBible === 'string' && parsedBible.trim().startsWith('{')) {
      try {
        parsedBible = JSON.parse(parsedBible);
      } catch {
        // biarkan sebagai string
      }
    }
    setPreviousCharacterBible(parsedBible);
    setWizardResetKey((k) => k + 1);
    setActiveTab('wizard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartNewProject = () => {
    handleResetProjectSession();
    setWizardResetKey((k) => k + 1);
    setActiveTab('wizard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (isCheckingAuth || !student) {
    return (
      <ErrorBoundary>
        <WelcomeAuthGate isValidating={isCheckingAuth} errorMessage={authError} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#FFFDF8] overflow-x-hidden">
      <Navbar
        student={student}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onLogout={handleLogout}
        projectsCount={projects.length}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 py-5 sm:py-6 lg:py-8 pb-36 md:pb-10">
        {activeTab === 'wizard' ? (
          <AnimationWizard
            key={wizardResetKey}
            studentId={student.user_id}
            studentCredits={student.credits}
            isUnlimitedCredits={Boolean(student.isUnlimited)}
            onCreditsChange={(nextBalance) =>
              setStudent((prev) => (prev ? { ...prev, credits: nextBalance } : prev))
            }
            activeProjectId={activeProjectId}
            activeProjectTitle={activeProjectTitle}
            existingScenes={existingScenes}
            totalCreditsSpent={totalCreditsSpent}
            sceneNumber={sceneNumber}
            previousCharacterBible={previousCharacterBible}
            onChangeCharacterBible={setPreviousCharacterBible}
            onResetProjectSession={handleResetProjectSession}
            onProjectSaved={handleProjectSaved}
            onContinueNextScene={handleContinueNextScene}
            onSessionExpired={handleSessionExpired}
          />
        ) : (
          <MyProjectsGallery
            projects={projects}
            storageAvailable={storageAvailable}
            isLoading={isLoadingProjects}
            errorMessage={projectsError}
            onRefresh={loadStudentProjects}
            onProjectDeleted={(deletedId) => {
              setProjects((prev) => prev.filter((p) => p.id !== deletedId));
              if (activeProjectId === deletedId) {
                handleResetProjectSession();
              }
            }}
            onContinueProject={handleContinueExistingProject}
            onStartNewProject={handleStartNewProject}
            onSessionExpired={handleSessionExpired}
          />
        )}
        {activeTab === 'admin' && student.isAdmin && (
          <AdminVideoLibrary onSessionExpired={handleSessionExpired} />
        )}
      </main>

      <footer className="hidden md:block border-t border-amber-100 bg-white/70 py-5 text-xs text-slate-500 font-medium">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>
            Keeps &amp; Kids AI Animation Studio · Ekosistem Kelas Qiza (animasi.qiza.my.id)
          </p>
          <p>Studio Video AI (Veo 3.1) untuk Usia 8–14 Tahun</p>
        </div>
      </footer>
      </div>
    </ErrorBoundary>
  );
}
