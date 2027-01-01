/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { SvgIcon } from '@/ui/components/basic/svgIcon';
import styles from './button.module.scss';
import clsx from 'clsx';

export interface ButtonProps extends Omit<React.DetailedHTMLProps<React.ButtonHTMLAttributes<HTMLButtonElement>, HTMLButtonElement>, 'aria-pressed'> {
  size?: 'S' | 'M' | 'L' | 'Fill';
  iconSvg?: string;
  /**
   * Raster icon source (data URI or URL). Takes precedence over `iconSvg`
   * when both are set — used for dynamic content-derived icons (OS file
   * icon, favicon). Falls through to `iconSvg` when absent.
   */
  iconImgSrc?: string;
  caption?: string;
  pressed?: boolean | undefined;
  primary?: boolean | undefined;
}

/**
 * The accessible name is the caption that is seen, which voice control says; `title` is then only the tooltip. Without
 * a caption, `title` is the name.
 */
export const Button = ({
  caption,
  iconSvg,
  iconImgSrc,
  size = 'M',
  pressed,
  primary,
  className,
  title,
  'aria-label': ariaLabel,
  ...restProps
}: ButtonProps) => {
  const hasIcon = !!iconImgSrc || !!iconSvg;
  return (
    <button
      className={clsx(
        styles['button'],
        size === 'L' && styles['size-l'],
        size === 'M' && styles['size-m'],
        size === 'S' && styles['size-s'],
        size === 'Fill' && styles['size-fill'],
        primary && styles['primary'],
        !hasIcon && caption && styles['only-caption'],
        hasIcon && !caption && styles['only-icon'],
        className
      )}
      aria-pressed={pressed}
      title={title || caption}
      aria-label={ariaLabel || (caption ? undefined : title)}
      {...restProps}
    >
      {iconImgSrc
        ? <img src={iconImgSrc} alt='' className={styles['button-icon']} draggable={false} />
        : iconSvg && <SvgIcon svg={iconSvg} className={styles['button-icon']}></SvgIcon>}
      {caption && <span>{caption}</span>}
    </button>
  );
}
