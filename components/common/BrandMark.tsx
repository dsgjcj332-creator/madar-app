import React from 'react';

interface BrandMarkProps {
  size?: number;
  variant?: 'primary' | 'dark' | 'light';
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 34,
  variant = 'primary',
  className = '',
}) => {
  const isLightFrame = variant === 'light';
  const fill = isLightFrame ? '#FFFFFF' : '#111111';
  const stroke = isLightFrame ? '#111111' : '#FFFFFF';
  const ringOpacity = isLightFrame ? 0.22 : 0.35;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="0.5"
        y="0.5"
        width="35"
        height="35"
        rx="9.5"
        fill={fill}
        stroke={isLightFrame ? '#E4E4E7' : '#111111'}
      />
      <circle
        cx="18"
        cy="18"
        r="10.5"
        stroke={stroke}
        strokeOpacity={ringOpacity}
        strokeWidth="1.2"
      />
      <ellipse
        cx="18"
        cy="18"
        rx="11"
        ry="5.5"
        transform="rotate(-32 18 18)"
        stroke={stroke}
        strokeWidth="1.5"
      />
      <circle cx="18" cy="18" r="2.7" fill={stroke} />
    </svg>
  );
};
