import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { DonationJourney } from '../illustrations/DonationArtwork';

export default function HeroSection() {
  return (
    <section className="bg-bg-paper py-12 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <h1 className="text-4xl sm:text-5xl font-medium leading-tight tracking-tight">Give sealed medicines a path to people who need them</h1>
          <p className="mt-6 text-lg leading-relaxed max-w-xl">MediBridge connects medicine donors, pharmacists, and NGOs. Submit unused, sealed medicines, follow their review, and coordinate an approved handover.</p>
          <div className="mt-8 flex flex-col sm:flex-row gap-4 sm:items-center">
            <Link to="/register" className="inline-flex justify-center items-center gap-2 rounded-lg bg-primary-700 hover:bg-primary-800 text-white px-5 py-3 font-medium">Start a donation <ArrowRight size={18} /></Link>
            <Link to="/register" className="inline-flex justify-center rounded-lg px-5 py-3 text-primary-800 font-medium hover:bg-white">Register your NGO</Link>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-hairline p-6 sm:p-8">
          <h2 className="text-xl mb-6">From sealed package to recorded handover</h2>
          <DonationJourney />
        </div>
      </div>
    </section>
  );
}
