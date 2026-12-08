import React from 'react';
import { X } from 'lucide-react';

interface LegalModalProps {
  doc: 'terms' | 'privacy' | null;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ doc, onClose }) => {
  if (!doc) return null;

  const isTerms = doc === 'terms';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="glass-panel rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 id="legal-modal-title" className="text-lg font-semibold text-white">
            {isTerms ? 'Terms & Conditions' : 'Privacy Policy'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal document"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-sm text-slate-300 leading-relaxed">
          {isTerms ? (
            <>
              <p className="text-xs text-slate-400">Effective Date: December 2026 · TubeBoost Creator Toolkit</p>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">1. Acceptance of Terms</h3>
                <p>
                  By creating a TubeBoost account or using our YouTube SEO, media analysis, chat, image creation, and text-to-speech features, you agree to these Terms &amp; Conditions.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">2. Creator Ownership &amp; Content</h3>
                <p>
                  You retain full ownership of your original prompts, uploaded photos and videos, generated titles, descriptions, hashtags, images, and audio exports. You are responsible for ensuring uploaded media does not infringe third-party copyrights or platform policies.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">3. Acceptable Use</h3>
                <p>
                  You agree not to use TubeBoost to generate misleading metadata, spam, deceptive impersonation, or unlawful media. AI-generated outputs should be reviewed by you before publishing to YouTube or other platforms.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">4. Service Availability</h3>
                <p>
                  TubeBoost provides unlimited creator workflows without artificial daily caps; however, external AI model processing remains subject to upstream network availability.
                </p>
              </section>
            </>
          ) : (
            <>
              <p className="text-xs text-slate-400">Effective Date: December 2026 · TubeBoost Creator Toolkit</p>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">1. Local Account &amp; History Storage</h3>
                <p>
                  Your profile information (name, email, username, language preference) and your generation history (SEO packs, chat transcripts, created images, and audio clips) are stored locally in your browser on your device so your workspace opens instantaneously.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">2. AI Processing</h3>
                <p>
                  When you submit a topic, URL, uploaded media file, chat message, image prompt, or speech script, the request is transmitted securely to our server endpoint to invoke Google Gemini models and return your result. API credentials remain strictly server-side.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-semibold text-white">3. Your Data Controls</h3>
                <p>
                  You can delete individual history records or clear your entire history at any time from the History Dashboard, or update your profile details in Settings.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
