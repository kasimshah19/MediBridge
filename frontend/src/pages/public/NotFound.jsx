import { Link } from 'react-router-dom';
import { FileQuestion, ArrowLeft } from 'lucide-react';
import Button from '../../components/ui/Button';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full text-center space-y-5 bg-white p-8 rounded-2xl border border-neutral-900/8 shadow-soft">
        <div className="w-12 h-12 rounded-xl bg-[#F4F4F5] border border-neutral-900/8 text-[#525252] flex items-center justify-center mx-auto">
          <FileQuestion className="w-6 h-6" strokeWidth={1.5} />
        </div>
        <div className="space-y-1.5">
          <span className="custody-stamp text-xs text-text-muted">404</span>
          <h2 className="text-2xl font-medium text-[#171717]">Page not found</h2>
          <p className="text-sm text-[#525252] leading-relaxed">
            The requested page does not exist or has moved.
          </p>
        </div>
        <div>
          <Link to="/">
            <Button variant="primary" size="md" className="w-full">
              <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
              Return to home
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
