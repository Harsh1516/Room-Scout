import { GoogleLogin } from '@react-oauth/google';
import { ErrorBoundary } from '../common/ErrorBoundary';

/**
 * Google OAuth pill button wrapped with a light flash sweep overlay.
 */
export function GoogleAuthButton({ onSuccess, onError, text = 'signin_with' }) {
  return (
    <div className="flex justify-center w-full">
      <div className="relative inline-flex items-center justify-center w-[280px] h-[40px] rounded-full overflow-hidden group">
        <ErrorBoundary fallback={null}>
          <GoogleLogin
            onSuccess={onSuccess}
            onError={onError}
            theme="filled_black"
            size="large"
            width="280"
            text={text}
            shape="pill"
          />
        </ErrorBoundary>
        <span
          aria-hidden="true"
          className="button-flash-sweep button-flash-sweep-light pointer-events-none z-20"
        />
      </div>
    </div>
  );
}
