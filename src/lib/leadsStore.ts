import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from './firebase';
import { buildDedupeKey } from '../shared/dedupe';
import {
  BLUEPRINT_LIMITS,
  CONFIDENCE_LEVELS,
  DATA_ORIGINS,
  ISSUE_CLASSIFICATIONS,
  OUTREACH_CHANNELS,
  REVIEW_STATUSES,
  VERIFICATION_STATUSES,
  clampText,
} from '../shared/validation';
import type {
  LeadReviewStatus,
  OutreachChannel,
  ResearchCard,
  ResearchMode,
  SavedLead,
} from '../shared/types';

const LOCAL_LEADS_KEY = 'nichesignal_demo_leads_v1';

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `lead_${Date.now()}`;
}

export function readLocalLeads(): SavedLead[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_LEADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SavedLead[]).map((item) => ({
      ...item,
      verificationStatus: VERIFICATION_STATUSES.includes(item.verificationStatus)
        ? item.verificationStatus
        : 'Verified Match',
      verifiedBusinessType: item.verifiedBusinessType || item.niche || 'Business',
      verifiedAddress: item.verifiedAddress || `${item.city}, ${item.country}`,
      issueClassification: ISSUE_CLASSIFICATIONS.includes(item.issueClassification)
        ? item.issueClassification
        : 'Suspected Problem',
    }));
  } catch {
    return [];
  }
}

export function writeLocalLeads(leads: SavedLead[]): void {
  try {
    window.localStorage.setItem(LOCAL_LEADS_KEY, JSON.stringify(leads.slice(0, 100)));
  } catch {
    // Ignore storage quota issues in restricted browsers
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = clampText(user.displayName || user.email?.split('@')[0] || 'Consultant', 120);
    const email = clampText(user.email || 'user@example.com', 200);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function logResearchRunToFirestore(
  ownerId: string,
  params: {
    niche: string;
    city: string;
    country: string;
    maxBusinesses: number;
    mode: ResearchMode;
    resultCount: number;
    duplicatesSkipped: number;
  },
): Promise<void> {
  const runId = sanitizeDocId(`run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const path = `researchRuns/${runId}`;
  try {
    await setDoc(doc(db, 'researchRuns', runId), {
      ownerId,
      niche: clampText(params.niche, BLUEPRINT_LIMITS.NICHE_MAX, 'Niche'),
      city: clampText(params.city, BLUEPRINT_LIMITS.CITY_MAX, 'City'),
      country: clampText(params.country, BLUEPRINT_LIMITS.COUNTRY_MAX, 'Country'),
      maxBusinesses: Math.max(1, Math.min(20, Math.round(params.maxBusinesses))),
      mode: params.mode === 'live' ? 'live' : 'demo',
      resultCount: Math.max(0, Math.min(20, Math.round(params.resultCount))),
      duplicatesSkipped: Math.max(0, Math.min(100, Math.round(params.duplicatesSkipped))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeUserLeads(
  ownerId: string,
  onData: (leads: SavedLead[]) => void,
  onError: (err: Error) => void,
): () => void {
  const path = 'leads';
  const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedLead[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : new Date().toISOString();
        const updatedTs = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate().toISOString() : createdTs;
        return {
          id: d.id,
          ownerId: String(data.ownerId || ownerId),
          dedupeKey: String(data.dedupeKey || ''),
          businessName: String(data.businessName || ''),
          niche: String(data.niche || ''),
          city: String(data.city || ''),
          country: String(data.country || ''),
          website: String(data.website || ''),
          sourceUrl: String(data.sourceUrl || ''),
          evidence: String(data.evidence || ''),
          observedIssue: String(data.observedIssue || ''),
          possibleImpact: String(data.possibleImpact || ''),
          confidence: CONFIDENCE_LEVELS.includes(data.confidence) ? data.confidence : 'Medium',
          dataOrigin: DATA_ORIGINS.includes(data.dataOrigin) ? data.dataOrigin : 'demo_sample',
          verificationStatus: VERIFICATION_STATUSES.includes(data.verificationStatus)
            ? data.verificationStatus
            : 'Verified Match',
          verifiedBusinessType: String(data.verifiedBusinessType || data.niche || 'Business'),
          verifiedAddress: String(data.verifiedAddress || `${data.city || ''}, ${data.country || ''}`),
          issueClassification: ISSUE_CLASSIFICATIONS.includes(data.issueClassification)
            ? data.issueClassification
            : 'Suspected Problem',
          aiSolutionSummary: String(data.aiSolutionSummary || ''),
          automationSolutionSummary: String(data.automationSolutionSummary || ''),
          nonAiSolutionSummary: String(data.nonAiSolutionSummary || ''),
          outreachSubject: String(data.outreachSubject || ''),
          outreachBody: String(data.outreachBody || ''),
          outreachChannel: OUTREACH_CHANNELS.includes(data.outreachChannel) ? data.outreachChannel : 'email',
          reviewStatus: REVIEW_STATUSES.includes(data.reviewStatus) ? data.reviewStatus : 'new',
          notes: String(data.notes || ''),
          createdAt: createdTs,
          updatedAt: updatedTs,
        };
      });

      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function saveLeadToFirestore(ownerId: string, card: ResearchCard): Promise<string> {
  if (card.verificationStatus === 'Rejected/Unverified') {
    throw new Error('Rejected/Unverified businesses cannot be saved as qualified leads.');
  }

  const dedupeKey = (card.dedupeKey || buildDedupeKey(card.businessName, card.website, card.city))
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, BLUEPRINT_LIMITS.DEDUPE_KEY_MAX);

  const leadId = sanitizeDocId(`${ownerId.slice(0, 16)}_${dedupeKey.slice(0, 90)}`);
  const path = `leads/${leadId}`;

  const payload = {
    ownerId,
    dedupeKey,
    businessName: clampText(card.businessName, BLUEPRINT_LIMITS.BUSINESS_NAME_MAX, 'Business'),
    niche: clampText(card.niche, BLUEPRINT_LIMITS.NICHE_MAX, 'General'),
    city: clampText(card.city, BLUEPRINT_LIMITS.CITY_MAX, 'City'),
    country: clampText(card.country, BLUEPRINT_LIMITS.COUNTRY_MAX, 'Country'),
    website: clampText(card.website, BLUEPRINT_LIMITS.URL_MAX, 'https://example.com'),
    sourceUrl: clampText(card.sourceUrl, BLUEPRINT_LIMITS.URL_MAX, card.website || 'https://example.com'),
    evidence: clampText(card.evidence, BLUEPRINT_LIMITS.EVIDENCE_MAX, 'Verified observation recorded.'),
    observedIssue: clampText(card.observedIssue, BLUEPRINT_LIMITS.ISSUE_MAX, 'Observed opportunity gap.'),
    possibleImpact: clampText(card.possibleImpact, BLUEPRINT_LIMITS.IMPACT_MAX, 'Potential workflow friction.'),
    confidence: CONFIDENCE_LEVELS.includes(card.confidence) ? card.confidence : 'Medium',
    dataOrigin: DATA_ORIGINS.includes(card.dataOrigin) ? card.dataOrigin : 'demo_sample',
    verificationStatus: VERIFICATION_STATUSES.includes(card.verificationStatus)
      ? card.verificationStatus
      : 'Verified Match',
    verifiedBusinessType: clampText(card.verifiedBusinessType, BLUEPRINT_LIMITS.VERIFIED_TYPE_MAX, card.niche),
    verifiedAddress: clampText(
      card.verifiedAddress,
      BLUEPRINT_LIMITS.VERIFIED_ADDRESS_MAX,
      `${card.city}, ${card.country}`,
    ),
    issueClassification: ISSUE_CLASSIFICATIONS.includes(card.issueClassification)
      ? card.issueClassification
      : 'Suspected Problem',
    aiSolutionSummary: clampText(card.aiSolutionSummary, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
    automationSolutionSummary: clampText(card.automationSolutionSummary, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
    nonAiSolutionSummary: clampText(card.nonAiSolutionSummary, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
    outreachSubject: clampText(card.outreachSubject, BLUEPRINT_LIMITS.OUTREACH_SUBJECT_MAX),
    outreachBody: clampText(card.outreachBody, BLUEPRINT_LIMITS.OUTREACH_BODY_MAX),
    outreachChannel: OUTREACH_CHANNELS.includes(card.outreachChannel) ? card.outreachChannel : 'email',
    reviewStatus: 'new' as LeadReviewStatus,
    notes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'leads', leadId), payload);
    return leadId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLeadReviewInFirestore(
  leadId: string,
  updates: { reviewStatus: LeadReviewStatus; notes: string },
): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      reviewStatus: REVIEW_STATUSES.includes(updates.reviewStatus) ? updates.reviewStatus : 'reviewed',
      notes: clampText(updates.notes, BLUEPRINT_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLeadOutreachInFirestore(
  leadId: string,
  updates: {
    outreachSubject: string;
    outreachBody: string;
    outreachChannel: OutreachChannel;
    reviewStatus: LeadReviewStatus;
  },
): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      outreachSubject: clampText(updates.outreachSubject, BLUEPRINT_LIMITS.OUTREACH_SUBJECT_MAX),
      outreachBody: clampText(updates.outreachBody, BLUEPRINT_LIMITS.OUTREACH_BODY_MAX),
      outreachChannel: OUTREACH_CHANNELS.includes(updates.outreachChannel) ? updates.outreachChannel : 'email',
      reviewStatus: REVIEW_STATUSES.includes(updates.reviewStatus) ? updates.reviewStatus : 'outreach_ready',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLeadSolutionsInFirestore(
  leadId: string,
  updates: {
    aiSolutionSummary: string;
    automationSolutionSummary: string;
    nonAiSolutionSummary: string;
  },
): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      aiSolutionSummary: clampText(updates.aiSolutionSummary, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
      automationSolutionSummary: clampText(updates.automationSolutionSummary, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
      nonAiSolutionSummary: clampText(updates.nonAiSolutionSummary, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLeadFromFirestore(leadId: string): Promise<void> {
  const path = `leads/${leadId}`;
  try {
    await deleteDoc(doc(db, 'leads', leadId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
