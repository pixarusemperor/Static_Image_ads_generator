import React from 'react';

export interface TemplateLadbible237Props {
  backgroundImage?: string;
  badgeText?: string;
  insetImage?: string;
  showInset?: boolean | string;
  headline?: string;
  underlineColor?: string;
  accentColor?: string;
  highlightColor?: string;
  footerTag?: string;
  width?: number;
  height?: number;
}

interface HeadlineWord {
  text: string;
  highlight: boolean;
}

/**
 * Splits a bracketed headline into individually wrappable words while preserving
 * [highlight] spans across whitespace. Example: "ELLE CACHE [SON TÉLÉPHONE] ?"
 */
function parseHeadlineWords(text: string): HeadlineWord[] {
  const words: HeadlineWord[] = [];
  const pushSegment = (segment: string, highlight: boolean) => {
    segment
      .split(/\s+/)
      .filter((w) => w.length > 0)
      .forEach((word) => words.push({ text: word.toUpperCase(), highlight }));
  };

  const regex = /\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushSegment(text.substring(lastIndex, match.index), false);
    }
    pushSegment(match[1], true);
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    pushSegment(text.substring(lastIndex), false);
  }

  if (words.length === 0 && text.trim().length > 0) {
    pushSegment(text, false);
  }

  return words;
}

export const TemplateLadbible237: React.FC<TemplateLadbible237Props> = ({
  backgroundImage = '/templates/assets/subject_couple.png',
  badgeText = 'ACTU 237',
  insetImage = '',
  showInset = false,
  headline = "QUAND ELLE S'ÉLOIGNE EN SILENCE, [RÉVEILLE TON BANGALA] AVANT QU'IL SOIT TROP TARD",
  underlineColor = '#E50914',
  accentColor,
  highlightColor,
  footerTag = 'DOUALA · CAMEROUN',
  width = 1080,
  height = 1350,
}) => {
  const scale = width / 1080;
  const accent = accentColor || highlightColor || '#E50914';
  const shouldShowInset =
    (showInset === true || showInset === 'true') &&
    typeof insetImage === 'string' &&
    insetImage.trim().length > 0;
  const words = parseHeadlineWords(headline);

  const plainLength = headline.replace(/\[|\]/g, '').trim().length;
  const headlineFontSize =
    plainLength <= 58
      ? 76
      : plainLength <= 82
        ? 68
        : plainLength <= 106
          ? 60
          : 54;
  const fontSizePx = Math.round(headlineFontSize * scale);
  const wordGap = Math.round(fontSizePx * 0.26);

  const insetSize = Math.round(260 * scale);
  const insetPadding = Math.round(9 * scale);
  const insetInnerSize = insetSize - insetPadding * 2;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: '#000000',
        position: 'relative',
        fontFamily: 'Inter',
        overflow: 'hidden',
      }}
    >
      {/* 1. Full-bleed background plate */}
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          left: 0,
          top: 0,
          width: `${width}px`,
          height: `${height}px`,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={backgroundImage}
          alt="Background Plate"
          loading="lazy"
          decoding="async"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      </div>

      {/* 2. Guaranteed-contrast bottom gradient scrim */}
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          left: 0,
          bottom: 0,
          width: `${width}px`,
          height: `${Math.round(800 * scale)}px`,
          backgroundImage:
            'linear-gradient(to top, rgba(0, 0, 0, 0.98) 0%, rgba(0, 0, 0, 0.92) 38%, rgba(0, 0, 0, 0.58) 68%, rgba(0, 0, 0, 0) 100%)',
        }}
      />

      {/* 3. Top-left white-bordered circular inset (toggleable) */}
      {shouldShowInset && (
        <div
          style={{
            display: 'flex',
            position: 'absolute',
            left: `${Math.round(56 * scale)}px`,
            top: `${Math.round(56 * scale)}px`,
            width: `${insetSize}px`,
            height: `${insetSize}px`,
            borderRadius: `${Math.round(insetSize / 2)}px`,
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 6px 22px rgba(0, 0, 0, 0.55)',
          }}
        >
          <div
            style={{
              display: 'flex',
              width: `${insetInnerSize}px`,
              height: `${insetInnerSize}px`,
              borderRadius: `${Math.round(insetInnerSize / 2)}px`,
              overflow: 'hidden',
              backgroundColor: '#1F2937',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={insetImage}
              alt="Mystery Oil Inset"
              loading="lazy"
              decoding="async"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          </div>
        </div>
      )}

      {/* 4. Top-right white rectangular news badge */}
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: `${Math.round(56 * scale)}px`,
          right: `${Math.round(56 * scale)}px`,
          backgroundColor: '#FFFFFF',
          padding: `${Math.round(13 * scale)}px ${Math.round(22 * scale)}px`,
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 6px 22px rgba(0, 0, 0, 0.55)',
        }}
      >
        <span
          style={{
            color: '#000000',
            fontFamily: 'Anton',
            fontSize: `${Math.round(42 * scale)}px`,
            lineHeight: 1,
            letterSpacing: '0.5px',
            textTransform: 'uppercase',
          }}
        >
          {badgeText}
        </span>
      </div>

      {/* 5. Bottom headline block with highlights + red underline bar */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          position: 'absolute',
          left: `${Math.round(56 * scale)}px`,
          right: `${Math.round(56 * scale)}px`,
          bottom: `${Math.round(138 * scale)}px`,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          {words.map((word, index) => (
            <span
              key={`${word.text}-${index}`}
              style={{
                color: word.highlight ? accent : '#FFFFFF',
                fontFamily: 'Anton',
                fontSize: `${fontSizePx}px`,
                lineHeight: 1.08,
                marginRight: `${wordGap}px`,
                textTransform: 'uppercase',
              }}
            >
              {word.text}
            </span>
          ))}
        </div>

        {/* Red underline bar */}
        <div
          style={{
            display: 'flex',
            width: '100%',
            height: `${Math.round(8 * scale)}px`,
            backgroundColor: underlineColor,
            marginTop: `${Math.round(20 * scale)}px`,
          }}
        />
      </div>

      {/* 6. Italic footer / location tag */}
      {footerTag && (
        <div
          style={{
            display: 'flex',
            position: 'absolute',
            left: `${Math.round(56 * scale)}px`,
            right: `${Math.round(56 * scale)}px`,
            bottom: `${Math.round(54 * scale)}px`,
            alignItems: 'center',
          }}
        >
          <span
            style={{
              color: '#F3F4F6',
              fontFamily: 'Inter',
              fontSize: `${Math.round(30 * scale)}px`,
              fontWeight: 700,
              fontStyle: 'italic',
              letterSpacing: '1.2px',
              textTransform: 'uppercase',
            }}
          >
            {footerTag}
          </span>
        </div>
      )}
    </div>
  );
};
