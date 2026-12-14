import React, { useState, useEffect } from 'react';
import { Send, Trash2, MessageCircle, Sparkles, AlertCircle } from 'lucide-react';
import { apiGetPostComments, apiAddPostComment, apiDeletePostComment } from '../../api';
import VerifiedBadge from './VerifiedBadge';

function formatCommentTime(isoStr) {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "À l'instant";
  if (diffSec < 3600) return `Il y a ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `Il y a ${Math.floor(diffSec / 3600)} h`;
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export default function PostCommentsSection({
  postId,
  postArtistId,
  currentUser,
  onCountChange,
  compact = false,
}) {
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!postId) return;
    let active = true;
    const loadComments = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiGetPostComments(postId);
        if (active) {
          const list = Array.isArray(res) ? res : [];
          setComments(list);
          if (onCountChange) onCountChange(list.length);
        }
      } catch (err) {
        if (active) setError(err.message || 'Impossible de charger les commentaires');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadComments();
    return () => {
      active = false;
    };
  }, [postId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting || !postId) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await apiAddPostComment(postId, trimmed);
      setComments((prev) => {
        const next = [...prev, created];
        if (onCountChange) onCountChange(next.length);
        return next;
      });
      setText('');
    } catch (err) {
      setError(err.message || "Erreur lors de l'envoi du commentaire");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId) => {
    if (!postId || !commentId) return;
    try {
      await apiDeletePostComment(postId, commentId);
      setComments((prev) => {
        const next = prev.filter((c) => c.id !== commentId);
        if (onCountChange) onCountChange(next.length);
        return next;
      });
    } catch (err) {
      setError(err.message || 'Impossible de supprimer ce commentaire');
    }
  };

  const isAdmin =
    currentUser && ['super_admin', 'moderator'].includes(currentUser.role);

  return (
    <div
      className={`${
        compact ? 'p-3' : 'p-4'
      } border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#0D0D16]/90 space-y-3 transition-colors`}
    >
      {/* En-tête */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-gray-200">
          <MessageCircle className="w-3.5 h-3.5 text-amber-500" />
          <span>Commentaires ({comments.length})</span>
        </div>
      </div>

      {/* Erreur éventuelle */}
      {error && (
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Liste des commentaires */}
      {loading ? (
        <div className="py-4 text-center text-xs text-slate-500 dark:text-gray-400">
          Chargement des commentaires...
        </div>
      ) : comments.length === 0 ? (
        <div className="py-3 px-3 rounded-2xl bg-white/70 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/5 text-center text-xs text-slate-500 dark:text-gray-400">
          Aucun commentaire pour l&apos;instant. Soyez le premier à réagir !
        </div>
      ) : (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {comments.map((c) => {
            const canDelete =
              currentUser &&
              (currentUser.id === c.user_id ||
                currentUser.id === postArtistId ||
                isAdmin);
            const initial = (c.author_name || 'F')[0]?.toUpperCase() || 'F';

            return (
              <div
                key={c.id}
                className={`flex items-start gap-2.5 p-2.5 rounded-2xl border transition-colors ${
                  c.is_post_artist
                    ? 'bg-gradient-to-r from-amber-500/10 to-orange-500/10 border-amber-400/35'
                    : 'bg-white dark:bg-white/[0.04] border-slate-200/80 dark:border-white/10'
                }`}
              >
                {c.author_avatar ? (
                  <img
                    src={c.author_avatar}
                    alt={c.author_name}
                    className="w-8 h-8 rounded-full object-cover flex-shrink-0 border border-white/20"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-purple-600 to-amber-500 text-white text-xs font-black flex items-center justify-center flex-shrink-0">
                    {initial}
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                        {c.author_name}
                      </span>
                      <VerifiedBadge verified={c.author_verified} size="xs" />
                      {c.is_post_artist && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[9px] font-black text-amber-700 dark:text-amber-300 uppercase">
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>Créateur de Contenu</span>
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400 dark:text-gray-500">
                        {formatCommentTime(c.created_at)}
                      </span>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        className="text-slate-400 hover:text-rose-500 transition-colors p-0.5"
                        title="Supprimer le commentaire"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-700 dark:text-gray-200 whitespace-pre-wrap break-words leading-relaxed">
                    {c.content}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Formulaire d'ajout de commentaire */}
      {currentUser ? (
        <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            placeholder="Ajouter un commentaire..."
            className="flex-1 bg-white dark:bg-[#151524] border border-slate-200 dark:border-white/15 rounded-2xl px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={submitting || !text.trim()}
            className="px-3.5 py-2 rounded-2xl bg-gradient-to-r from-[#FF5500] to-[#F59E0B] hover:brightness-110 disabled:opacity-45 text-white font-black text-xs flex items-center gap-1.5 shadow-sm transition-all flex-shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{submitting ? 'Envoi...' : 'Publier'}</span>
          </button>
        </form>
      ) : (
        <p className="text-[11px] text-center text-slate-500 dark:text-gray-400 pt-1">
          Connectez-vous pour commenter cette publication.
        </p>
      )}
    </div>
  );
}
