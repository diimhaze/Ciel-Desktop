import { ArrowUpRight, LogIn, Settings, UserRound } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { getLastNonSettingsHref, isSettingsPath } from './navigationMemory';
import { Menu, MenuHeader, MenuItem, MenuSeparator } from '@/components/Menu';
import { useRefreshYtAuth, useSelectChannel, useSetConnected, useYtAuth } from '@/extension/useYtAuth';

const SIGN_IN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https://music.youtube.com/';
const avatarClass = 'inline-grid flex-none place-items-center rounded-full bg-quinary object-cover type-[600_11px/1] text-secondary';

function Avatar({ src, name, size }: { src: string | null; name: string; size: number }) {
  return src ? (
    <img className={avatarClass} src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" />
  ) : (
    <span className={avatarClass} style={{ width: size, height: size }} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Account and settings share a single sidebar control, including when signed out. */
export function AccountButton() {
  const status = useYtAuth();
  const select = useSelectChannel();
  const connect = useSetConnected();
  const refresh = useRefreshYtAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const inSettings = isSettingsPath(location.pathname);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const auth = status.state === 'ready' ? status.auth : null;
  const active = auth?.active;

  return (
    <>
      <button
        type="button"
        className="flex w-full min-w-0 items-center gap-2.5 rounded-nav px-1.5 py-1.5 text-start type-body-reduced text-primary hover:bg-quinary aria-expanded:bg-quinary"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        {active ? <Avatar src={active.avatarUrl} name={active.name} size={28} /> : (
          <span className="grid size-7 flex-none place-items-center rounded-full bg-quinary text-secondary">
            <UserRound size={17} />
          </span>
        )}
        <span className="sidebar-label min-w-0 flex-1 truncate">{active?.name ?? 'Account'}</span>
      </button>
      {anchor && (
        <Menu anchor={anchor} placement="above-start" onClose={close} label="Account" panelClassName="w-[min(260px,calc(100vw-16px))]">
          <MenuItem icon={<Settings size={17} />} onSelect={() => {
            close(); navigate(inSettings ? getLastNonSettingsHref() : '/settings', { state: { restoreScroll: true } });
          }}>
            {inSettings ? 'Close Settings' : 'Settings'}
          </MenuItem>
          <MenuSeparator />
          {!auth?.browserSignedIn && (
            <MenuItem icon={<LogIn size={17} />} trailing={<ArrowUpRight size={13} />}
              onSelect={() => { close(); window.open(SIGN_IN_URL, '_blank', 'noreferrer'); }}>
              Sign in with Google
            </MenuItem>
          )}
          {auth?.browserSignedIn && !auth.connected && (
            <MenuItem disabled={connect.isPending} onSelect={() => { close(); connect.mutate(true); }}>
              Connect YouTube Music
            </MenuItem>
          )}
          {auth?.connected && !active && (
            <MenuItem disabled={refresh.isPending} onSelect={() => { close(); refresh.mutate(); }}>
              Retry YouTube Sign-In
            </MenuItem>
          )}
          {auth && active && auth.accounts.map((account) => (
            <div key={account.authUser} role="group" aria-label={account.email ?? account.name}>
              <MenuHeader>{account.email ?? account.name}</MenuHeader>
              {account.channels.map((channel) => (
                <MenuItem key={channel.id} checked={channel.id === active.id}
                  icon={<Avatar src={channel.avatarUrl} name={channel.name} size={20} />}
                  trailing={channel.brand ? 'Brand' : undefined}
                  onSelect={() => { close(); if (channel.id !== active.id) select.mutate(channel.id); }}>
                  {channel.name}
                </MenuItem>
              ))}
            </div>
          ))}
          {auth?.browserSignedIn && (
            <MenuItem trailing={<ArrowUpRight size={13} />}
              onSelect={() => { close(); window.open(SIGN_IN_URL.replace('ServiceLogin', 'AddSession'), '_blank', 'noreferrer'); }}>
              Add Account
            </MenuItem>
          )}
          {auth?.connected && (
            <MenuItem destructive onSelect={() => { close(); connect.mutate(false); }}>
              Disconnect from Ciel
            </MenuItem>
          )}
        </Menu>
      )}
    </>
  );
}
