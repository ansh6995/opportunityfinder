import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogIn, LogOut } from 'lucide-react';
import { LeadPipeline } from './components/LeadPipeline';
import { OpportunityWorkbench } from './components/OpportunityWorkbench';
import { ProvidersView } from './components/ProvidersView';
import { ResearchWorkspace } from './components/ResearchWorkspace';
import {
  auth,
  signInWithGoogle,
  signOutAccount,
  testFirestoreConnection,
} from './lib/firebase';
import {
  deleteLeadFromFirestore,
  ensureUserProfile,
  logResearchRunToFirestore,
  readLocalLeads,
  saveLeadToFirestore,
  subscribeUserLeads,
  updateLeadOutreachInFirestore,
  updateLeadReviewInFirestore,
  updateLeadSolutionsInFirestore,
  writeLocalLeads,
} from './lib/leadsStore';
import type {
  LeadReviewStatus,
  ResearchCard,
  ResearchResponse,
  SavedLead,
} from './shared/types';

type ActiveSection = 'research' | 'leads' | 'providers';

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('research');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [cloudLeads, setCloudLeads] = useState<SavedLead[]>([]);
  const [localLeads, setLocalLeads] = useState<SavedLead[]>(() => readLocalLeads());
  const [lastResponse, setLastResponse] = useState<ResearchResponse | null>(null);
  const [inspectedCard, setInspectedCard] = useState<ResearchCard | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    testFirestoreConnection();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          setStatusMessage(err instanceof Error ? err.message : 'Profile sync failed.');
        }
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudLeads([]);
      return;
    }

    const unsubscribe = subscribeUserLeads(
      user.uid,
      (leads) => {
        setCloudLeads(leads);
      },
      (err) => {
        setStatusMessage(err.message);
      },
    );
    return unsubscribe;
  }, [authReady, user]);

  const activeLeads = user ? cloudLeads : localLeads;

  const savedDedupeKeys = useMemo(
    () => new Set(activeLeads.map((l) => l.dedupeKey)),
    [activeLeads],
  );

  const localPendingSyncCount = useMemo(() => {
    if (!user) return 0;
    const cloudKeys = new Set(cloudLeads.map((l) => l.dedupeKey));
    return localLeads.filter((l) => !cloudKeys.has(l.dedupeKey)).length;
  }, [user, cloudLeads, localLeads]);

  function notify(msg: string) {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }

  async function handleSignIn() {
    try {
      await signInWithGoogle();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    }
  }

  async function handleSignOut() {
    try {
      await signOutAccount();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sign out failed.');
    }
  }

  async function handleRunComplete(response: ResearchResponse) {
    setLastResponse(response);
    if (user && response.results.length > 0) {
      const sample = response.results[0];
      try {
        await logResearchRunToFirestore(user.uid, {
          niche: sample.niche,
          city: sample.city,
          country: sample.country,
          maxBusinesses: response.results.length,
          mode: response.mode,
          resultCount: response.results.length,
          duplicatesSkipped: response.duplicatesSkipped,
        });
      } catch {
        // Non-blocking audit log
      }
    }
  }

  async function handleSaveLead(card: ResearchCard) {
    if (card.verificationStatus === 'Rejected/Unverified') {
      notify(`${card.businessName} is Rejected/Unverified and cannot be saved to Leads.`);
      return;
    }

    if (savedDedupeKeys.has(card.dedupeKey)) {
      notify(`${card.businessName} is already saved in your Lead Pipeline.`);
      return;
    }

    if (user) {
      try {
        await saveLeadToFirestore(user.uid, card);
        notify(`Saved ${card.businessName} to Firestore.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to save lead to Firestore.');
      }
      return;
    }

    const now = new Date().toISOString();
    const newLead: SavedLead = {
      ...card,
      ownerId: 'local_demo_user',
      reviewStatus: 'new',
      notes: '',
      createdAt: now,
      updatedAt: now,
    };
    const next = [newLead, ...localLeads];
    setLocalLeads(next);
    writeLocalLeads(next);
    notify(`Saved ${card.businessName} to Local Demo Leads.`);
  }

  async function handleSaveOrUpdateFromWorkbench(updated: ResearchCard) {
    const existingLead = activeLeads.find((l) => l.dedupeKey === updated.dedupeKey);

    // Update current results view so card reflects latest solutions/outreach
    setLastResponse((prev) =>
      prev
        ? {
            ...prev,
            results: prev.results.map((r) => (r.dedupeKey === updated.dedupeKey ? updated : r)),
          }
        : prev,
    );

    if (!existingLead) {
      await handleSaveLead(updated);
      return;
    }

    if (user) {
      try {
        await updateLeadSolutionsInFirestore(existingLead.id, {
          aiSolutionSummary: updated.aiSolutionSummary,
          automationSolutionSummary: updated.automationSolutionSummary,
          nonAiSolutionSummary: updated.nonAiSolutionSummary,
        });
        await updateLeadOutreachInFirestore(existingLead.id, {
          outreachSubject: updated.outreachSubject,
          outreachBody: updated.outreachBody,
          outreachChannel: updated.outreachChannel,
          reviewStatus:
            existingLead.reviewStatus === 'new' ? 'outreach_ready' : existingLead.reviewStatus,
        });
        notify(`Updated ${updated.businessName} in Firestore.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to update lead.');
      }
      return;
    }

    const next = localLeads.map((l) =>
      l.id === existingLead.id
        ? {
            ...l,
            ...updated,
            reviewStatus: l.reviewStatus === 'new' ? ('outreach_ready' as LeadReviewStatus) : l.reviewStatus,
            updatedAt: new Date().toISOString(),
          }
        : l,
    );
    setLocalLeads(next);
    writeLocalLeads(next);
    notify(`Updated ${updated.businessName} locally.`);
  }

  async function handleUpdateReview(
    leadId: string,
    reviewStatus: LeadReviewStatus,
    notes: string,
  ) {
    if (user) {
      try {
        await updateLeadReviewInFirestore(leadId, { reviewStatus, notes });
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to update lead review.');
      }
      return;
    }

    const next = localLeads.map((l) =>
      l.id === leadId
        ? { ...l, reviewStatus, notes, updatedAt: new Date().toISOString() }
        : l,
    );
    setLocalLeads(next);
    writeLocalLeads(next);
  }

  async function handleDeleteLead(leadId: string) {
    if (user) {
      try {
        await deleteLeadFromFirestore(leadId);
        notify('Lead removed from Firestore.');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to delete lead.');
      }
      return;
    }

    const next = localLeads.filter((l) => l.id !== leadId);
    setLocalLeads(next);
    writeLocalLeads(next);
    notify('Lead removed from local pipeline.');
  }

  async function handleSyncLocalToCloud() {
    if (!user) return;
    const cloudKeys = new Set(cloudLeads.map((l) => l.dedupeKey));
    const toSync = localLeads.filter((l) => !cloudKeys.has(l.dedupeKey));
    let synced = 0;
    for (const item of toSync) {
      try {
        await saveLeadToFirestore(user.uid, item);
        synced += 1;
      } catch {
        break;
      }
    }
    if (synced > 0) {
      notify(`Synced ${synced} local lead(s) to Firestore.`);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Three-Zone Single-Row Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 md:gap-8">
          <a
            href="#research"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('research');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            NicheSignal
          </a>

          <nav aria-label="Primary navigation" className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveSection('research')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'research'
                  ? 'border-indigo-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Research
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('leads')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeSection === 'leads'
                  ? 'border-indigo-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="sm:hidden">Leads ({activeLeads.length})</span>
              <span className="hidden sm:inline">Lead Pipeline ({activeLeads.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('providers')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'providers'
                  ? 'border-indigo-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Providers
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="max-w-[120px] truncate hidden sm:inline">
                  {user.displayName || user.email}
                </span>
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="sm:hidden">Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="sm:hidden">Sign in</span>
                <span className="hidden sm:inline">Sign in with Google</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className="bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg flex items-center justify-between gap-4"
          >
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-slate-300 hover:text-white text-xs whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeSection === 'research' && (
          <ResearchWorkspace
            savedDedupeKeys={savedDedupeKeys}
            onRunComplete={handleRunComplete}
            onInspectCard={(card) => setInspectedCard(card)}
            onSaveLead={handleSaveLead}
            lastResponse={lastResponse}
          />
        )}

        {activeSection === 'leads' && (
          <LeadPipeline
            leads={activeLeads}
            isSignedIn={Boolean(user)}
            localPendingSyncCount={localPendingSyncCount}
            onSyncLocalToCloud={handleSyncLocalToCloud}
            onOpenWorkbench={(lead) => setInspectedCard(lead)}
            onUpdateReview={handleUpdateReview}
            onDeleteLead={handleDeleteLead}
            onGoToResearch={() => setActiveSection('research')}
          />
        )}

        {activeSection === 'providers' && <ProvidersView />}
      </main>

      <OpportunityWorkbench
        card={inspectedCard}
        isSaved={inspectedCard ? savedDedupeKeys.has(inspectedCard.dedupeKey) : false}
        onClose={() => setInspectedCard(null)}
        onSaveOrUpdateLead={handleSaveOrUpdateFromWorkbench}
      />
    </div>
  );
}
