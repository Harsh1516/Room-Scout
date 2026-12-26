import { useState } from 'react';
import { useScrollElevation } from '../hooks/useScrollElevation';
import { useLocation } from 'react-router-dom';
import { Left } from './navbar/Left';
import { Center } from './navbar/Center';
import { Right } from './navbar/Right';

function buildCurlyNavbarPath(troughY, crestY, period = 78, halfPeriods = 26) {
  const startX = -(halfPeriods + 0.5) * period;
  const endX = (halfPeriods + 0.5) * period;
  const q = period / 4;
  const h = period / 2;
  let d = `M ${startX} -20 L ${startX} ${troughY}`;
  for (let x = startX; x < endX - 0.5; x += period) {
    d += ` C ${x + q} ${troughY} ${x + q} ${crestY} ${x + h} ${crestY} C ${x + 3 * q} ${crestY} ${x + 3 * q} ${troughY} ${x + period} ${troughY}`;
  }
  return `${d} L ${endX} -20 Z`;
}

const MOBILE_CURLY_NAV_PATH = buildCurlyNavbarPath(67, 76);
const DESKTOP_CURLY_NAV_PATH = buildCurlyNavbarPath(79, 88);

/**
 * Navbar with responsive scroll-triggered elevation.
 * On search page, renders the frosted glass blur matching the top portion of the photo below (clear sky azure).
 */
export function Navbar({ onSearchSubmit, onLoginClick, onSelectUpload, onOpenBookings, bookingsCount, hasResults = true }) {
  const isElevated = useScrollElevation(20);
  const location = useLocation();
  const isSearchPage = location.pathname.startsWith('/search');
  const [isSearchActive, setIsSearchActive] = useState(false);

  return (
    <header className="relative w-full bg-transparent">
      {isSearchPage && hasResults && (
        <svg
          aria-hidden="true"
          className="fixed top-0 inset-x-0 w-full h-[108px] sm:h-[120px] z-35 pointer-events-none overflow-visible navbar-curly-shadow"
        >
          <svg x="50%" y="0" overflow="visible">
            <path d={MOBILE_CURLY_NAV_PATH} fill="#ffffff" className="sm:hidden" />
            <path d={DESKTOP_CURLY_NAV_PATH} fill="#ffffff" className="hidden sm:block" />
          </svg>
        </svg>
      )}
      <Left
        showBrand={true}
        showBack={isSearchPage}
        isHidden={isSearchActive}
        onSelectUpload={onSelectUpload}
        isElevated={isElevated}
      />
      <Center
        onSearchSubmit={onSearchSubmit}
        isElevated={isElevated}
        onSearchActiveChange={setIsSearchActive}
      />
      <Right
        onLoginClick={onLoginClick}
        onOpenBookings={onOpenBookings}
        bookingsCount={bookingsCount}
        onSelectUpload={onSelectUpload}
        isElevated={isElevated}
        isHidden={isSearchActive}
      />
    </header>
  );
}

export default Navbar;
