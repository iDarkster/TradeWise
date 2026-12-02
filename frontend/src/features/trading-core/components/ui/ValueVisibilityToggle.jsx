import { cn } from '../../lib/cn.js';
import { useValueVisibility } from '../../providers/value-visibility-context.js';
import { IconButton } from './IconButton.jsx';
import { EyeIcon, EyeOffIcon } from './icons.jsx';

/** Eye / eye-off control that masks every <Amount> in trading-core. */
export function ValueVisibilityToggle({ size = 'sm', className }) {
  const { hidden, toggle } = useValueVisibility();

  return (
    <IconButton
      label={hidden ? 'Show amounts' : 'Hide amounts'}
      size={size}
      aria-pressed={hidden}
      onClick={toggle}
      className={cn(className)}
    >
      {hidden ? <EyeIcon /> : <EyeOffIcon />}
    </IconButton>
  );
}
