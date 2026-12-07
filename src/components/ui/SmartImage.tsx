import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';

type Props = React.ImgHTMLAttributes<HTMLImageElement> & {
  /** Classes for the wrapper that holds the placeholder (size it like the image) */
  wrapperClassName?: string;
};

const POSITIONED = /(^|\s)(absolute|fixed)(\s|$)/;

/**
 * Image that shows a soft grey placeholder until it has loaded and fades in,
 * and a neutral icon if the picture can't be loaded, so users never see a broken image.
 */
export const SmartImage: React.FC<Props> = ({ wrapperClassName, className, onLoad, onError, alt, ...rest }) => {
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const position = POSITIONED.test(wrapperClassName || '') ? '' : 'relative';

  return (
    <div className={`${position} overflow-hidden bg-slate-100 ${wrapperClassName || ''}`}>
      {state === 'loading' && <div className="absolute inset-0 animate-pulse bg-slate-200/70" />}
      {state === 'error' ? (
        <div className="absolute inset-0 flex items-center justify-center text-slate-300">
          <ImageOff className="w-8 h-8" />
        </div>
      ) : (
        <img
          {...rest}
          alt={alt}
          className={`${className || ''} transition-opacity duration-300 ${state === 'ok' ? 'opacity-100' : 'opacity-0'}`}
          onLoad={(e) => {
            setState('ok');
            onLoad?.(e);
          }}
          onError={(e) => {
            setState('error');
            onError?.(e);
          }}
        />
      )}
    </div>
  );
};
