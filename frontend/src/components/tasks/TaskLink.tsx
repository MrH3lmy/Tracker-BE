import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { useTaskOrigin } from '../../hooks/useTaskNavigation';

export function TaskLink(props: Omit<ComponentProps<typeof Link>, 'state'>) {
  const state = useTaskOrigin();
  return <Link {...props} state={state} />;
}
