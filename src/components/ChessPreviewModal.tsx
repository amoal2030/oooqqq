import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  RotateCcw,
  ShoppingBag,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  FILES,
  FISCHER_SAMPLE_PUZZLES,
  RANKS,
  evaluatePuzzleMove,
  getLegalMovesForSquare,
  type BoardMap,
  type ChessPiece,
} from '../utils/chessEngine';
import type { Book, CurrencyCode, CurrencyConfig } from '../types/store';
import { formatMoney } from '../utils/pricing';

interface ChessPreviewModalProps {
  isOpen: boolean;
  initialPuzzleIndex?: number;
  book: Book;
  currency: CurrencyCode;
  currencies: Record<CurrencyCode, CurrencyConfig>;
  onClose: () => void;
  onBuyBook: (book: Book) => void;
}

const PIECE_UNICODE: Record<string, string> = {
  wK: '♔',
  wQ: '♕',
  wR: '♖',
  wB: '♗',
  wN: '♘',
  wP: '♙',
  bK: '♚',
  bQ: '♛',
  bR: '♜',
  bB: '♝',
  bN: '♞',
  bP: '♟',
};

const PIECE_NAME_AR: Record<string, string> = {
  K: 'ملك',
  Q: 'وزير',
  R: 'رخ',
  B: 'فيل',
  N: 'حصان',
  P: 'بيدق',
};

function renderPieceGlyph(piece: ChessPiece) {
  const symbol = PIECE_UNICODE[`${piece.color}${piece.type}`] || '';
  const isWhite = piece.color === 'w';
  return (
    <span
      className={`text-[30px] sm:text-[36px] leading-none select-none transition-transform duration-150 ${
        isWhite
          ? 'text-[#FAF5EA] drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)]'
          : 'text-[#121418] drop-shadow-[0_1px_1px_rgba(245,240,230,0.45)]'
      }`}
      aria-hidden="true"
    >
      {symbol}
    </span>
  );
}

export const ChessPreviewModal: React.FC<ChessPreviewModalProps> = ({
  isOpen,
  initialPuzzleIndex = 0,
  book,
  currency,
  currencies,
  onClose,
  onBuyBook,
}) => {
  const [puzzleIndex, setPuzzleIndex] = useState(initialPuzzleIndex);
  const puzzle = FISCHER_SAMPLE_PUZZLES[puzzleIndex] ?? FISCHER_SAMPLE_PUZZLES[0];

  const [board, setBoard] = useState<BoardMap>(puzzle.initialBoard);
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [legalTargets, setLegalTargets] = useState<string[]>([]);
  const [status, setStatus] = useState<'playing' | 'step_correct' | 'wrong' | 'solved'>('playing');
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [showHint, setShowHint] = useState(false);
  const [solvedIds, setSolvedIds] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPuzzleIndex(initialPuzzleIndex);
    }
  }, [isOpen, initialPuzzleIndex]);

  useEffect(() => {
    const active = FISCHER_SAMPLE_PUZZLES[puzzleIndex] ?? FISCHER_SAMPLE_PUZZLES[0];
    setBoard(active.initialBoard);
    setStepIndex(0);
    setSelectedSquare(null);
    setLegalTargets([]);
    setStatus('playing');
    setFeedbackMessage('');
    setShowHint(false);
    setLastMove(null);
  }, [puzzleIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleReset = () => {
    setBoard(puzzle.initialBoard);
    setStepIndex(0);
    setSelectedSquare(null);
    setLegalTargets([]);
    setStatus('playing');
    setFeedbackMessage('');
    setShowHint(false);
    setLastMove(null);
  };

  const handleSquareClick = (sq: string) => {
    if (status === 'solved') return;

    const clickedPiece = board[sq];

    // If a white piece is already selected and user clicks a legal destination square
    if (selectedSquare && legalTargets.includes(sq)) {
      const evaluation = evaluatePuzzleMove(puzzle, board, stepIndex, selectedSquare, sq);
      setSelectedSquare(null);
      setLegalTargets([]);

      if (evaluation.outcome === 'solved') {
        setBoard(evaluation.nextBoard);
        setStepIndex(evaluation.nextStepIndex);
        setStatus('solved');
        setFeedbackMessage(evaluation.messageAr);
        setLastMove({ from: selectedSquare, to: sq });
        setSolvedIds((prev) => (prev.includes(puzzle.id) ? prev : [...prev, puzzle.id]));
      } else if (evaluation.outcome === 'step_correct') {
        setBoard(evaluation.nextBoard);
        setStepIndex(evaluation.nextStepIndex);
        setStatus('step_correct');
        setFeedbackMessage(evaluation.messageAr);
        setLastMove({ from: selectedSquare, to: sq });
      } else {
        setStatus('wrong');
        setFeedbackMessage(evaluation.messageAr);
      }
      return;
    }

    // Selecting a white piece
    if (clickedPiece && clickedPiece.color === 'w') {
      if (selectedSquare === sq) {
        setSelectedSquare(null);
        setLegalTargets([]);
      } else {
        setSelectedSquare(sq);
        setLegalTargets(getLegalMovesForSquare(board, sq));
        if (status === 'wrong') {
          setStatus('playing');
          setFeedbackMessage('');
        }
      }
      return;
    }

    // Clear selection if clicking elsewhere
    setSelectedSquare(null);
    setLegalTargets([]);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-6 overflow-y-auto"
    >
      <div className="glass-card relative w-full max-w-5xl rounded-2xl p-5 sm:p-8 my-auto border border-[#D4AF37]/25">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#F5F0E6]/10 pb-4">
          <div>
            <p className="text-xs font-medium text-[#D4AF37] tracking-wide">
              معاينة تفاعلية مجانية · {puzzle.lessonLabel}
            </p>
            <h2 id="preview-modal-title" className="font-amiri text-2xl sm:text-3xl font-bold text-[#F5F0E6] mt-1">
              {puzzle.titleAr}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة المعاينة"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#F5F0E6]/15 text-[#B8B0A0] hover:text-[#F5F0E6] hover:border-[#D4AF37]/40 transition-colors cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main 2-column content: Interactive Chessboard + Controls */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Chessboard Container (LTR strictly for standard a1-h8 algebraic orientation) */}
          <div className="lg:col-span-7 flex flex-col items-center">
            <div
              dir="ltr"
              className="w-full max-w-[440px] aspect-square rounded-xl overflow-hidden border-2 border-[#D4AF37]/40 shadow-[0_24px_50px_-16px_rgba(0,0,0,0.85)]"
            >
              <div className="grid grid-cols-8 grid-rows-8 h-full w-full">
                {RANKS.map((rank, rIdx) =>
                  FILES.map((file, fIdx) => {
                    const sq = `${file}${rank}`;
                    const isLight = (rIdx + fIdx) % 2 === 0;
                    const piece = board[sq];
                    const isSelected = selectedSquare === sq;
                    const isLegalTarget = legalTargets.includes(sq);
                    const isLastMoveSq = lastMove?.from === sq || lastMove?.to === sq;

                    let bgClass = isLight ? 'bg-[#E8DEC8]' : 'bg-[#6E4F3A]';
                    if (isLastMoveSq) {
                      bgClass = isLight ? 'bg-[#DFC98E]' : 'bg-[#947239]';
                    }
                    if (isSelected) {
                      bgClass = 'bg-[#D94E28]';
                    }

                    const pieceDesc = piece
                      ? `${piece.color === 'w' ? 'أبيض' : 'أسود'} ${PIECE_NAME_AR[piece.type]}`
                      : 'فارغ';

                    return (
                      <button
                        key={sq}
                        type="button"
                        data-square={sq}
                        aria-label={`مربع ${sq} ${pieceDesc}`}
                        onClick={() => handleSquareClick(sq)}
                        className={`relative flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:z-10 ${bgClass}`}
                      >
                        {/* Rank coordinate on file a */}
                        {fIdx === 0 && (
                          <span
                            className={`pointer-events-none absolute top-0.5 left-1 font-montserrat text-[10px] font-semibold ${
                              isLight ? 'text-[#5A3E2B]/70' : 'text-[#F5F0E6]/65'
                            }`}
                          >
                            {rank}
                          </span>
                        )}
                        {/* File coordinate on rank 1 */}
                        {rIdx === 7 && (
                          <span
                            className={`pointer-events-none absolute bottom-0.5 right-1 font-montserrat text-[10px] font-semibold ${
                              isLight ? 'text-[#5A3E2B]/70' : 'text-[#F5F0E6]/65'
                            }`}
                          >
                            {file}
                          </span>
                        )}

                        {/* Legal move highlight */}
                        {isLegalTarget && !piece && (
                          <span className="h-3.5 w-3.5 rounded-full bg-[#D94E28]/75 ring-2 ring-[#F5F0E6]/70" />
                        )}
                        {isLegalTarget && piece && (
                          <span className="pointer-events-none absolute inset-1 rounded-full border-[3px] border-[#D94E28]" />
                        )}

                        {piece && renderPieceGlyph(piece)}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Puzzle Stepper Pills -> Clean segmented buttons */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {FISCHER_SAMPLE_PUZZLES.map((item, idx) => {
                const isSolved = solvedIds.includes(item.id);
                const isCurrent = idx === puzzleIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPuzzleIndex(idx)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isCurrent
                        ? 'bg-[#D94E28] text-[#F5F0E6]'
                        : isSolved
                        ? 'bg-[#1D212A] text-[#D4AF37] border border-[#D4AF37]/40'
                        : 'bg-[#15181E] text-[#B8B0A0] border border-[#F5F0E6]/10 hover:text-[#F5F0E6]'
                    }`}
                  >
                    لغز {idx + 1} {isSolved ? '✓' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Instructions, Feedback, Controls, Purchase CTA */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="rounded-xl bg-[#15181E]/90 border border-[#F5F0E6]/10 p-4">
                <p className="text-xs text-[#D4AF37] font-semibold">المطلوب في هذا اللغز</p>
                <p className="mt-1.5 text-base font-semibold text-[#F5F0E6] leading-relaxed">
                  {puzzle.instructionAr}
                </p>
                <p className="mt-2 text-xs text-[#B8B0A0]">
                  اضغط على قطعة بيضاء لإظهار نقلاتها القانونية ثم اضغط على المربع المستهدف.
                </p>
              </div>

              {/* Feedback Area */}
              {status === 'solved' && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-4 flex items-start gap-3"
                >
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-emerald-300">إجابة صحيحة — كش ملك!</p>
                    <p className="mt-1 text-sm text-[#F5F0E6]/90 leading-relaxed">{feedbackMessage}</p>
                  </div>
                </div>
              )}

              {status === 'step_correct' && (
                <div
                  role="status"
                  className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/40 p-4 flex items-start gap-3"
                >
                  <CheckCircle2 className="h-5 w-5 text-[#D4AF37] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-[#D4AF37]">نقلة ممتازة — واصل الهجوم!</p>
                    <p className="mt-1 text-sm text-[#F5F0E6]/90 leading-relaxed">{feedbackMessage}</p>
                  </div>
                </div>
              )}

              {status === 'wrong' && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#D94E28]/15 border border-[#D94E28]/50 p-4 flex items-start gap-3"
                >
                  <AlertCircle className="h-5 w-5 text-[#E55C36] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-[#F5A894]">حاول مرة أخرى</p>
                    <p className="mt-1 text-sm text-[#F5F0E6]/90 leading-relaxed">{feedbackMessage}</p>
                  </div>
                </div>
              )}

              {/* Hint Box */}
              {showHint && (
                <div className="rounded-xl bg-[#1D212A] border border-[#D4AF37]/25 p-4 text-sm text-[#F5F0E6]/90 leading-relaxed">
                  <span className="font-bold text-[#D4AF37] ml-1">تلميح:</span>
                  {puzzle.hintAr}
                </div>
              )}

              {/* Utility Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#D4AF37]/30 text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors cursor-pointer"
                >
                  <Lightbulb className="h-4 w-4" />
                  {showHint ? 'إخفاء التلميح' : 'إظهار تلميح'}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#F5F0E6]/15 text-[#B8B0A0] hover:text-[#F5F0E6] transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  إعادة اللغز
                </button>
                <div className="mr-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={puzzleIndex === 0}
                    onClick={() => setPuzzleIndex((i) => Math.max(0, i - 1))}
                    aria-label="اللغز السابق"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#F5F0E6]/15 text-[#F5F0E6] disabled:opacity-35 hover:border-[#D4AF37]/40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={puzzleIndex === FISCHER_SAMPLE_PUZZLES.length - 1}
                    onClick={() =>
                      setPuzzleIndex((i) => Math.min(FISCHER_SAMPLE_PUZZLES.length - 1, i + 1))
                    }
                    aria-label="اللغز التالي"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#F5F0E6]/15 text-[#F5F0E6] disabled:opacity-35 hover:border-[#D4AF37]/40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Purchase Full Book CTA */}
            <div className="border-t border-[#F5F0E6]/10 pt-5 space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-[#B8B0A0]">الكتاب الكامل (+275 لغزًا وتمرينًا)</span>
                <span className="font-montserrat text-xl font-bold text-[#D4AF37] tabular-nums">
                  {formatMoney(book.priceSar, currency, currencies)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBuyBook(book);
                }}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-5 py-3.5 text-sm font-bold text-[#F5F0E6] shadow-lg shadow-[#D94E28]/25 transition-colors cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4" />
                اشترِ كتاب «{book.title}» الكامل
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
