import { Link } from 'react-router-dom';
import Logo from '../common/Logo';

export default function Footer() {
  return (
    <footer className="border-t border-neutral-900/8 bg-[#F7F6F2] mt-auto">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          <div className="md:col-span-2 space-y-3">
            <Logo size="md" />
            <p className="text-sm text-[#525252] max-w-md leading-relaxed">
              MediBridge connects medicine donors, licensed pharmacists, and non-profit healthcare clinics with documented batch screening and QR custody records.
            </p>
          </div>

          <div>
            <h5 className="text-xs font-medium text-[#171717] mb-3">Platform</h5>
            <ul className="space-y-2 text-sm text-[#525252]">
              <li><Link to="/#how-it-works" className="hover:text-[#171717] transition-colors">How it works</Link></li>
              <li><Link to="/verify" className="hover:text-[#171717] transition-colors">Verify medicine QR</Link></li>
              <li><Link to="/for-ngos" className="hover:text-[#171717] transition-colors">For NGOs and clinics</Link></li>
              <li>
                <a href="/api/health" target="_blank" rel="noopener noreferrer" className="hover:text-[#171717] transition-colors inline-flex items-center gap-2">
                  <span>System status</span>
                  <span className="inline-flex items-center gap-1 text-xs text-[#16A34A]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                    Online
                  </span>
                </a>
              </li>
              <li><Link to="/about" className="hover:text-[#171717] transition-colors">About</Link></li>
              <li><Link to="/register" className="hover:text-[#171717] transition-colors">Register</Link></li>
            </ul>
          </div>

          <div>
            <h5 className="text-xs font-medium text-[#171717] mb-3">Compliance & legal</h5>
            <ul className="space-y-2 text-sm text-[#525252]">
              <li><Link to="/terms" className="hover:text-[#171717] transition-colors">Terms of service</Link></li>
              <li><Link to="/privacy" className="hover:text-[#171717] transition-colors">Privacy policy</Link></li>
              <li className="text-[#737373]">Sealed packaging only</li>
              <li className="text-[#737373]">Minimum 60 days shelf life</li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-neutral-900/8">
          <div className="p-4 rounded-xl bg-white border border-neutral-900/8 text-xs text-[#525252] leading-relaxed mb-6">
            <strong className="font-medium text-[#171717]">Regulatory notice:</strong> MediBridge is an academic and technology demonstration platform. Medicines are redistributed only through licensed, verified institutions in line with applicable rules. Open strips, loose tablets, injections, narcotics, and cold-chain items are prohibited.
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-[#737373] gap-4">
            <p>© {new Date().getFullYear()} MediBridge</p>
            <p>Pharmacist-verified healthcare redistribution</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
