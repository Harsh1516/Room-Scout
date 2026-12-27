/**
 * Shared floating circular wishlist toggle button for stay media/hero containers.
 */
export function WishlistHeartButton({
  isSaved,
  onToggle,
  className = '',
  iconClassName = 'w-7 h-7 sm:w-8 sm:h-8',
  unsavedIconClassName = 'text-white',
}) {
  const saved = Boolean(isSaved);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.(e);
      }}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      aria-label={saved ? 'Remove stay from wishlist' : 'Add stay to wishlist'}
      aria-pressed={saved}
      title={saved ? 'Remove from Wishlist' : 'Save to Wishlist'}
      className={`backdrop-blur-md text-white flex items-center justify-center transition-all hover:scale-105 active:scale-90 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${className}`}
    >
      <svg
        aria-hidden="true"
        className={`${iconClassName} transition-all duration-200 ${
          saved ? 'text-[#FF385C] scale-105' : unsavedIconClassName
        }`}
        viewBox="0 0 32 32"
        fill={saved ? '#FF385C' : 'none'}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 28c7-4.73 14-10 14-17a6.98 6.98 0 0 0-7-7c-1.8 0-3.58.68-4.95 2.05L16 8.1l-2.05-2.05a6.98 6.98 0 0 0-9.9 0A6.98 6.98 0 0 0 2 11c0 7 7 12.27 14 17z" />
      </svg>
    </button>
  );
}

export default WishlistHeartButton;
