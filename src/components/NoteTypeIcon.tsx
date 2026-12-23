import React from 'react';
import { IconBolt, IconBook, IconNote } from '@tabler/icons-react';
import { NoteType } from '../types/note';

interface NoteTypeIconProps {
  type: NoteType;
  className?: string;
  /** Inherit parent text color (e.g. inside filled Monochrome/CTA badges) */
  inheritColor?: boolean;
}

const NOTE_TYPE_ICON_COLOR: Record<NoteType, string> = {
  fleeting: 'var(--fleet-accent)',
  literature: 'var(--lit-accent)',
  permanent: 'var(--perm-accent)',
};

export const NoteTypeIcon: React.FC<NoteTypeIconProps> = ({
  type,
  className = 'w-4 h-4',
  inheritColor = false,
}) => {
  const style = inheritColor ? undefined : { color: NOTE_TYPE_ICON_COLOR[type] };
  const iconClassName = `${className} shrink-0`;

  if (type === 'fleeting') {
    return (
      <IconBolt
        className={iconClassName}
        style={style}
        stroke={1.75}
        aria-hidden="true"
      />
    );
  }

  if (type === 'literature') {
    return (
      <IconBook
        className={iconClassName}
        style={style}
        stroke={1.75}
        aria-hidden="true"
      />
    );
  }

  return (
    <IconNote
      className={iconClassName}
      style={style}
      stroke={1.75}
      aria-hidden="true"
    />
  );
};
