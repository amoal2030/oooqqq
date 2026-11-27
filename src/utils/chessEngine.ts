export type PieceColor = 'w' | 'b';
export type PieceType = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';

export interface ChessPiece {
  color: PieceColor;
  type: PieceType;
}

export type BoardMap = Record<string, ChessPiece>;

export interface PuzzleStep {
  from: string;
  to: string;
  opponentReply?: {
    from: string;
    to: string;
  };
  feedbackAr: string;
}

export interface ChessPuzzle {
  id: string;
  lessonLabel: string;
  titleAr: string;
  instructionAr: string;
  hintAr: string;
  explanationAr: string;
  initialBoard: BoardMap;
  steps: PuzzleStep[];
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export function squareToCoords(sq: string): { file: number; rank: number } | null {
  if (sq.length !== 2) return null;
  const file = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rank = parseInt(sq[1], 10) - 1;
  if (file < 0 || file > 7 || Number.isNaN(rank) || rank < 0 || rank > 7) return null;
  return { file, rank };
}

export function coordsToSquare(file: number, rank: number): string | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}`;
}

/**
 * Generates pseudo-legal destination squares for a piece on `fromSquare`.
 * Respects board bounds, piece movement vectors, line-of-sight blocking,
 * and prevents capturing friendly pieces.
 */
export function getLegalMovesForSquare(board: BoardMap, fromSquare: string): string[] {
  const piece = board[fromSquare];
  const origin = squareToCoords(fromSquare);
  if (!piece || !origin) return [];

  const moves: string[] = [];

  const addSlidingMoves = (directions: Array<[number, number]>) => {
    for (const [df, dr] of directions) {
      let f = origin.file + df;
      let r = origin.rank + dr;
      while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
        const target = coordsToSquare(f, r)!;
        const occupant = board[target];
        if (!occupant) {
          moves.push(target);
        } else {
          if (occupant.color !== piece.color) {
            moves.push(target);
          }
          break;
        }
        f += df;
        r += dr;
      }
    }
  };

  switch (piece.type) {
    case 'R':
      addSlidingMoves([
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]);
      break;
    case 'B':
      addSlidingMoves([
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]);
      break;
    case 'Q':
      addSlidingMoves([
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]);
      break;
    case 'N': {
      const jumps: Array<[number, number]> = [
        [1, 2],
        [2, 1],
        [2, -1],
        [1, -2],
        [-1, -2],
        [-2, -1],
        [-2, 1],
        [-1, 2],
      ];
      for (const [df, dr] of jumps) {
        const target = coordsToSquare(origin.file + df, origin.rank + dr);
        if (!target) continue;
        const occupant = board[target];
        if (!occupant || occupant.color !== piece.color) {
          moves.push(target);
        }
      }
      break;
    }
    case 'K': {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df === 0 && dr === 0) continue;
          const target = coordsToSquare(origin.file + df, origin.rank + dr);
          if (!target) continue;
          const occupant = board[target];
          if (!occupant || occupant.color !== piece.color) {
            moves.push(target);
          }
        }
      }
      break;
    }
    case 'P': {
      const dir = piece.color === 'w' ? 1 : -1;
      const startRank = piece.color === 'w' ? 1 : 6;
      const oneAhead = coordsToSquare(origin.file, origin.rank + dir);
      if (oneAhead && !board[oneAhead]) {
        moves.push(oneAhead);
        const twoAhead = coordsToSquare(origin.file, origin.rank + 2 * dir);
        if (origin.rank === startRank && twoAhead && !board[twoAhead]) {
          moves.push(twoAhead);
        }
      }
      for (const df of [-1, 1]) {
        const diag = coordsToSquare(origin.file + df, origin.rank + dir);
        if (diag && board[diag] && board[diag].color !== piece.color) {
          moves.push(diag);
        }
      }
      break;
    }
  }

  return moves;
}

export function applyBoardMove(board: BoardMap, from: string, to: string): BoardMap {
  const piece = board[from];
  if (!piece) return board;
  const next: BoardMap = { ...board };
  delete next[from];
  next[to] = piece;
  return next;
}

export interface MoveEvaluation {
  outcome: 'illegal' | 'wrong' | 'step_correct' | 'solved';
  nextBoard: BoardMap;
  nextStepIndex: number;
  messageAr: string;
}

export function evaluatePuzzleMove(
  puzzle: ChessPuzzle,
  currentBoard: BoardMap,
  stepIndex: number,
  from: string,
  to: string
): MoveEvaluation {
  const piece = currentBoard[from];
  if (!piece || piece.color !== 'w') {
    return {
      outcome: 'illegal',
      nextBoard: currentBoard,
      nextStepIndex: stepIndex,
      messageAr: 'اختر قطعة بيضاء لتحريكها أولاً.',
    };
  }

  const legal = getLegalMovesForSquare(currentBoard, from);
  if (!legal.includes(to)) {
    return {
      outcome: 'illegal',
      nextBoard: currentBoard,
      nextStepIndex: stepIndex,
      messageAr: 'هذه النقلة غير قانونية لهذه القطعة.',
    };
  }

  const expected = puzzle.steps[stepIndex];
  if (!expected) {
    return {
      outcome: 'solved',
      nextBoard: currentBoard,
      nextStepIndex: stepIndex,
      messageAr: puzzle.explanationAr,
    };
  }

  if (expected.from === from && expected.to === to) {
    let updatedBoard = applyBoardMove(currentBoard, from, to);
    const isFinalStep = stepIndex >= puzzle.steps.length - 1;
    if (isFinalStep) {
      return {
        outcome: 'solved',
        nextBoard: updatedBoard,
        nextStepIndex: stepIndex + 1,
        messageAr: expected.feedbackAr,
      };
    }

    if (expected.opponentReply) {
      updatedBoard = applyBoardMove(
        updatedBoard,
        expected.opponentReply.from,
        expected.opponentReply.to
      );
    }

    return {
      outcome: 'step_correct',
      nextBoard: updatedBoard,
      nextStepIndex: stepIndex + 1,
      messageAr: expected.feedbackAr,
    };
  }

  return {
    outcome: 'wrong',
    nextBoard: currentBoard,
    nextStepIndex: stepIndex,
    messageAr:
      'نقلة غير دقيقة — يملك الأسود مخرجًا أو دفاعًا ضد هذه الحركة. أعد النظر في حماية الصف الأخير ومربعات هروب الملك.',
  };
}

export const FISCHER_SAMPLE_PUZZLES: ChessPuzzle[] = [
  {
    id: 'fischer-back-rank-1',
    lessonLabel: 'اللغز 01 · الفصل الأول',
    titleAr: 'كش ملك الصف الخلفي الكلاسيكي',
    instructionAr: 'الأبيض يلعب ويكسب بكش ملك في نقلة واحدة.',
    hintAr: 'الملك الأسود محاصر خلف بيادقه الثلاثة. انظر إلى العمود المفتوح (d).',
    explanationAr:
      'أحسنت! النقلة Rd8# توجه كش ملك حاسمًا في الصف الثامن؛ البيادق التي تحمي الملك عادةً أصبحت جدارًا يمنعه من الهروب.',
    initialBoard: {
      g8: { color: 'b', type: 'K' },
      f7: { color: 'b', type: 'P' },
      g7: { color: 'b', type: 'P' },
      h7: { color: 'b', type: 'P' },
      b5: { color: 'b', type: 'R' },
      d1: { color: 'w', type: 'R' },
      g1: { color: 'w', type: 'K' },
      f2: { color: 'w', type: 'P' },
      g2: { color: 'w', type: 'P' },
      h2: { color: 'w', type: 'P' },
    },
    steps: [
      {
        from: 'd1',
        to: 'd8',
        feedbackAr: 'كش ملك مثالي (Rd8#)! هذا هو حجر الأساس في منهج بوبي فيشر لقراءة الصف الخلفي.',
      },
    ],
  },
  {
    id: 'fischer-queen-support-2',
    lessonLabel: 'اللغز 02 · الفصل الثاني',
    titleAr: 'تعاون الوزير والفيل في الهجوم المباشر',
    instructionAr: 'الأبيض يلعب ويحسم الدور بكش ملك في نقلة واحدة.',
    hintAr: 'الفيل على المربع c4 يحمي المربع f7. أي قطعة يمكنها الهبوط هناك؟',
    explanationAr:
      'ممتاز! Qxf7# كش ملك مباشر؛ الوزير محمي بالفيل على c4 فلا يستطيع الملك الأسود أسره ولا الهروب إلى أي مربع آمن.',
    initialBoard: {
      e8: { color: 'b', type: 'K' },
      d8: { color: 'b', type: 'Q' },
      f8: { color: 'b', type: 'B' },
      d7: { color: 'b', type: 'P' },
      e7: { color: 'b', type: 'P' },
      f7: { color: 'b', type: 'P' },
      g7: { color: 'b', type: 'P' },
      f3: { color: 'w', type: 'Q' },
      c4: { color: 'w', type: 'B' },
      g1: { color: 'w', type: 'K' },
      g2: { color: 'w', type: 'P' },
      h2: { color: 'w', type: 'P' },
    },
    steps: [
      {
        from: 'f3',
        to: 'f7',
        feedbackAr: 'رائع! كش ملك بالوزير المدعوم بالفيل (Qxf7#). تنسيق القطع يصنع الفارق دائمًا.',
      },
    ],
  },
  {
    id: 'fischer-smothered-mate-3',
    lessonLabel: 'اللغز 03 · الفصل الثالث',
    titleAr: 'كش ملك الحصان المخنوق',
    instructionAr: 'الأبيض يلعب ويوجه كش ملك فريدًا بالحصان في نقلة واحدة.',
    hintAr: 'الحصان وحده قادر على القفز فوق القطع وتهديد الملك المحبوس في الزاوية h8.',
    explanationAr:
      'عبقري! Nf7# هو «الكش المخنوق» الشهير؛ قطع الأسود نفسها تغلق كل منافذ الهروب حول ملكه في الزاوية.',
    initialBoard: {
      h8: { color: 'b', type: 'K' },
      g8: { color: 'b', type: 'R' },
      g7: { color: 'b', type: 'P' },
      h7: { color: 'b', type: 'P' },
      g5: { color: 'w', type: 'N' },
      g1: { color: 'w', type: 'K' },
      f2: { color: 'w', type: 'P' },
      g2: { color: 'w', type: 'P' },
      h2: { color: 'w', type: 'P' },
    },
    steps: [
      {
        from: 'g5',
        to: 'f7',
        feedbackAr: 'كش ملك مخنوق مذهل (Nf7#)! الحصان ينهي الدور دون أن تستطيع أي قطعة صده.',
      },
    ],
  },
  {
    id: 'fischer-decoy-sacrifice-4',
    lessonLabel: 'اللغز 04 · الفصل الرابع',
    titleAr: 'تضحية الوزير لإزالة المدافع (نقلتان)',
    instructionAr: 'الأبيض يلعب ويكسب في نقلتين عبر تضحية تكتيكية جريئة.',
    hintAr: 'الرخ الأسود في c8 يحرس الصف الثامن. ضحِّ بوزيرك على e8 لإجباره على الأسر ثم أدخل برخّك!',
    explanationAr:
      'أداء أستاذ كبير! التضحية Qe8+ أجبرت الأسود على الأسر بالرخ (Rxe8)، فترك الصف الخلفي مفتوحًا أمام الرخ الأبيض (Rxe8#).',
    initialBoard: {
      g8: { color: 'b', type: 'K' },
      f7: { color: 'b', type: 'P' },
      g7: { color: 'b', type: 'P' },
      h7: { color: 'b', type: 'P' },
      c8: { color: 'b', type: 'R' },
      e5: { color: 'w', type: 'Q' },
      e1: { color: 'w', type: 'R' },
      g1: { color: 'w', type: 'K' },
      f2: { color: 'w', type: 'P' },
      g2: { color: 'w', type: 'P' },
      h2: { color: 'w', type: 'P' },
    },
    steps: [
      {
        from: 'e5',
        to: 'e8',
        opponentReply: { from: 'c8', to: 'e8' },
        feedbackAr: 'تضحية رائعة (Qe8+)! الأسود أُجبر على الأسر بالرخ (Rxe8). الآن أتمّ الكش الحاسم برخّك!',
      },
      {
        from: 'e1',
        to: 'e8',
        feedbackAr: 'كش ملك (Rxe8#)! أزلت المدافع وأنهيت الدور على طريقة بوبي فيشر.',
      },
    ],
  },
];
