import React from 'react';
import { SubjectAccentTheme } from '../../utils/freePdfHelpers';

interface FreePdfDocumentIconProps {
  fileType?: string;
  theme: SubjectAccentTheme;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Automatic crisp color-coded document icon for Free PDFs.
 * Eliminates the need to upload separate thumbnail images for every PDF.
 */
export const FreePdfDocumentIcon: React.FC<FreePdfDocumentIconProps> = ({
  fileType = 'PDF',
  theme,
  size = 'md',
  className = ''
}) => {
  const normalizedType = (fileType || 'PDF').toUpperCase().slice(0, 4);

  const wellClasses =
    size === 'sm'
      ? 'w-11 h-11 rounded-xl'
      : size === 'lg'
      ? 'w-20 h-22 rounded-2xl'
      : 'w-16 h-[74px] sm:w-[72px] sm:h-[82px] rounded-2xl';

  const svgClasses =
    size === 'sm'
      ? 'w-7 h-8'
      : size === 'lg'
      ? 'w-12 h-14'
      : 'w-11 h-12 sm:w-12 sm:h-14';

  return (
    <div
      className={`${wellClasses} ${theme.iconWellBg} border ${theme.iconWellBorder} flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 48 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${svgClasses} drop-shadow-[0_2px_4px_rgba(0,0,0,0.08)]`}
      >
        {/* Document body */}
        <path
          d="M8 2H31L42 13V50C42 52.2091 40.2091 54 38 54H8C5.79086 54 4 52.2091 4 50V6C4 3.79086 5.79086 2 8 2Z"
          fill="#FFFFFF"
          stroke={theme.docAccentHex}
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
        {/* Folded corner */}
        <path
          d="M31 2V11C31 12.1046 31.8954 13 33 13H42L31 2Z"
          fill={theme.docFoldHex}
        />
        {/* Minimal document content lines */}
        <rect x="10" y="13" width="15" height="2.6" rx="1.3" fill={theme.docAccentHex} fillOpacity="0.25" />
        <rect x="10" y="19" width="24" height="2.4" rx="1.2" fill="#D6D3D1" />
        <rect x="10" y="24.5" width="20" height="2.4" rx="1.2" fill="#E7E5E4" />
        {/* File type ribbon badge */}
        <rect
          x="2"
          y="33"
          width="36"
          height="14"
          rx="3.5"
          fill={theme.docAccentHex}
        />
        <text
          x="20"
          y="43.3"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
          fontWeight="800"
          fontSize="10"
          letterSpacing="0.8"
        >
          {normalizedType}
        </text>
      </svg>
    </div>
  );
};
