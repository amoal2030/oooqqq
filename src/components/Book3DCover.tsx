import React from 'react';
import type { Book } from '../types/store';

interface Book3DCoverProps {
  book: Book;
  onOpenPreview: () => void;
}

export const Book3DCover: React.FC<Book3DCoverProps> = ({ book, onOpenPreview }) => {
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={onOpenPreview}
        aria-label={`فتح المعاينة التفاعلية لكتاب ${book.title}`}
        className="book-stage group relative cursor-pointer bg-transparent border-0 p-4 focus-visible:outline-2 focus-visible:outline-[#D4AF37] rounded-2xl"
      >
        {/* Warm studio ambient aura behind the 3D book */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-6 rounded-full ambient-glow-orange opacity-80 transition-opacity duration-500 group-hover:opacity-100"
        />

        <div className="book-3d">
          {/* Spine */}
          <div className="book-spine flex flex-col items-center justify-between py-6 px-1">
            <span className="font-cinzel text-[9px] tracking-[0.2em] text-[#F5F0E6]/85 [writing-mode:vertical-rl]">
              MATE PAGE
            </span>
            <span className="w-4 h-px bg-[#D4AF37]/70" />
            <span className="font-amiri text-xs font-bold text-[#F5F0E6] [writing-mode:vertical-rl] truncate max-h-44">
              {book.title}
            </span>
            <span className="w-3 h-3 rounded-full border border-[#D4AF37]/70" />
          </div>

          {/* Ivory Stacked Pages Edge */}
          <div className="book-pages" />
          <div className="book-top-pages" />

          {/* Back Cover */}
          <div className="book-back" />

          {/* Front Hardcover Face */}
          <div
            className="book-front"
            style={{
              background:
                'linear-gradient(155deg, #E25830 0%, #D94E28 45%, #B83A18 82%, #9A2E11 100%)',
            }}
          >
            {book.coverImageUrl ? (
              <div className="relative h-full w-full">
                <img
                  src={book.coverImageUrl}
                  alt={`غلاف كتاب ${book.title}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="book-paper-grain pointer-events-none absolute inset-0" />
              </div>
            ) : (
              <div className="relative flex h-full w-full flex-col justify-between p-5 sm:p-6 text-right select-none">
                {/* Vintage cloth/paper grain overlay */}
                <div aria-hidden="true" className="book-paper-grain pointer-events-none absolute inset-0" />

                {/* Classic gold double editorial border */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-3 rounded-[4px] border border-[#F5F0E6]/35"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[17px] rounded-[2px] border border-[#D4AF37]/45"
                />

                {/* Top Author & Edition Header */}
                <div className="relative z-10 flex items-center justify-between pt-2 px-2">
                  <span className="font-cinzel text-[9px] tracking-[0.22em] text-[#F5F0E6]/85">
                    CLASSIC EDITION
                  </span>
                  <span className="font-cairo text-[11px] font-semibold text-[#F5F0E6]/90">
                    {book.author}
                  </span>
                </div>

                {/* Title Block */}
                <div className="relative z-10 mt-2 px-2 text-center">
                  <h2 className="font-amiri text-[30px] sm:text-[34px] font-bold leading-[1.2] text-[#F5F0E6] drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]">
                    {book.title}
                  </h2>
                  <p className="mt-1.5 font-cinzel text-[9.5px] tracking-[0.22em] text-[#F5F0E6]/80">
                    BOBBY FISCHER TEACHES CHESS
                  </p>
                  <div className="mx-auto mt-3 flex items-center justify-center gap-2">
                    <span className="h-px w-8 bg-[#D4AF37]/75" />
                    <span className="h-1.5 w-1.5 rotate-45 bg-[#D4AF37]" />
                    <span className="h-px w-8 bg-[#D4AF37]/75" />
                  </div>
                </div>

                {/* Central Black & Ivory Chess Pieces Illustration */}
                <div className="relative z-10 my-auto flex items-center justify-center py-2">
                  <svg
                    viewBox="0 0 220 156"
                    className="w-[186px] sm:w-[206px] h-auto drop-shadow-[0_12px_18px_rgba(13,15,18,0.45)]"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                  >
                    {/* Subtle Chessboard Plinth */}
                    <path d="M22 128L198 128L182 146L38 146Z" fill="#15181E" fillOpacity="0.88" />
                    <path d="M46 128H74L68 146H42L46 128Z" fill="#F5F0E6" fillOpacity="0.88" />
                    <path d="M98 128H126L124 146H96L98 128Z" fill="#F5F0E6" fillOpacity="0.88" />
                    <path d="M150 128H176L168 146H146L150 128Z" fill="#F5F0E6" fillOpacity="0.88" />
                    <path d="M22 128H198" stroke="#D4AF37" strokeWidth="1.4" />

                    {/* Back-left Black Rook */}
                    <g transform="translate(36, 44)">
                      <path
                        d="M12 10H18V16H23V10H29V16H34V10H40V22L35 28V66L42 75V83H10V75L17 66V28L12 22V10Z"
                        fill="#121418"
                        stroke="#D4AF37"
                        strokeOpacity="0.55"
                        strokeWidth="1.2"
                      />
                      <path d="M18 30H34" stroke="#F5F0E6" strokeOpacity="0.22" strokeWidth="1.2" />
                    </g>

                    {/* Center-left Ivory King */}
                    <g transform="translate(76, 12)">
                      <path d="M34 4V18M27 11H41" stroke="#F5F0E6" strokeWidth="3.2" strokeLinecap="round" />
                      <path
                        d="M21 25C21 20 27 18 34 18C41 18 47 20 47 25L44 37H24L21 25Z"
                        fill="#F5F0E6"
                        stroke="#8B5A2B"
                        strokeOpacity="0.45"
                        strokeWidth="1.2"
                      />
                      <path
                        d="M24 38H44L41 52L48 92L54 102V114H14V102L20 92L27 52L24 38Z"
                        fill="#F5F0E6"
                        stroke="#8B5A2B"
                        strokeOpacity="0.42"
                        strokeWidth="1.2"
                      />
                      <path d="M22 42H46" stroke="#D4AF37" strokeWidth="2" />
                      <path d="M17 104H51" stroke="#D4AF37" strokeWidth="1.6" />
                    </g>

                    {/* Foreground-right Obsidian Knight */}
                    <g transform="translate(126, 36)">
                      <path
                        d="M24 12C33 10 44 16 49 27C52 34 51 45 45 55L49 77L54 85V92H14V85L20 77C22 66 25 56 26 48C21 48 16 51 12 48C9 45 10 38 14 33L21 23L18 15L24 12Z"
                        fill="#121418"
                        stroke="#F5F0E6"
                        strokeOpacity="0.48"
                        strokeWidth="1.3"
                      />
                      <circle cx="24" cy="27" r="1.8" fill="#D4AF37" />
                      <path d="M18 85H50" stroke="#D4AF37" strokeOpacity="0.7" strokeWidth="1.4" />
                    </g>
                  </svg>
                </div>

                {/* Bottom Translator & Publisher Footer */}
                <div className="relative z-10 border-t border-[#F5F0E6]/25 pt-2.5 pb-1 px-2 flex items-center justify-between">
                  <span className="font-cairo text-[11px] text-[#F5F0E6]/90">
                    {book.translator ? `ترجمة: ${book.translator}` : book.edition}
                  </span>
                  <span className="font-cinzel text-[10px] font-semibold tracking-[0.18em] text-[#F5F0E6]">
                    MATE PAGE
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Soft Floor Shadow */}
        <div aria-hidden="true" className="book-shadow mx-auto mt-6 h-7 w-56 rounded-full" />
      </button>

      <p className="mt-1 text-xs text-[#B8B0A0] tracking-wide">
        اضغط على الغلاف لفتح المعاينة وتجربة الألغاز التفاعلية
      </p>
    </div>
  );
};
