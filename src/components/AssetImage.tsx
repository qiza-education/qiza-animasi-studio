/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - ASSET IMAGE WITH SVG FALLBACK
 * File: src/components/AssetImage.tsx
 */

import React, { useState } from 'react';

interface AssetImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
}

export const AssetImage: React.FC<AssetImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallback
}) => {
  const [hasError, setHasError] = useState(false);
  const trimmedSrc = (src || '').trim();

  if (!trimmedSrc || hasError) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={trimmedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
