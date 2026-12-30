/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

interface Props {
  title: string;
  hint: string;
  accept: string; // e.g. ".xlsx,.csv,.pdf"
  onFiles: (files: File[]) => void;
  busy?: string;
  compact?: boolean;
  children?: ReactNode; // loaded-file chips etc.
}

// Every upload box: click to browse OR drag and drop.
export function Dropzone({ title, hint, accept, onFiles, busy, compact, children }: Props) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) inputRef.current?.click();
      }}
      className={`dropzone${over ? ' over' : ''}${compact ? ' compact' : ''}`}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (files.length) onFiles(files);
      }}
    >
      <div className="dz-title">{title}</div>
      <div style={{ fontSize: '0.8rem' }}>{busy || hint}</div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.length) onFiles(files);
          e.target.value = '';
        }}
      />
      {children}
    </div>
  );
}
