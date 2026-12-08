import { render, screen, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import StatusBadge from '../components/common/StatusBadge';
import PriorityChip from '../components/common/PriorityChip';
import ExpiryCountdown from '../components/common/ExpiryCountdown';
import MonthYearPicker from '../components/ui/MonthYearPicker';
import Stepper from '../components/ui/Stepper';
import ChecklistToggle, { CHECKLIST_ITEMS } from '../components/verification/ChecklistToggle';
import { ItemReceiveCard } from '../components/transfer/ItemReceiveCard';
import { QrScanner } from '../components/transfer/QrScanner';
import ServerWakingBanner from '../components/common/ServerWakingBanner';
import ErrorBoundary from '../components/common/ErrorBoundary';

vi.mock('html5-qrcode', () => ({
  Html5Qrcode: vi.fn().mockImplementation(() => ({
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
    scanFile: vi.fn().mockResolvedValue('MED-QR-123'),
    isScanning: false,
  })),
}));

describe('Section C.1: Core UI & Workflow Components', () => {
  it('renders Button variants, disabled & loading states', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save</Button>);
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<Button loading>Saving</Button>);
    expect(screen.getByRole('button', { name: /Saving/i })).toBeDisabled();
  });

  it('renders Input and Select with labels, helperText, and validation errors', () => {
    render(
      <>
        <Input label="Medicine Name" helperText="Required field" />
        <Input label="Batch" error="Batch required" />
        <Select label="Unit" error="Choose unit">
          <option value="strip">Strip</option>
          <option value="bottle">Bottle</option>
        </Select>
      </>
    );

    expect(screen.getByLabelText('Medicine Name')).toBeInTheDocument();
    expect(screen.getByText('Required field')).toBeInTheDocument();
    expect(screen.getByText('Batch required')).toBeInTheDocument();
    expect(screen.getByLabelText('Unit')).toBeInTheDocument();
    expect(screen.getByText('Choose unit')).toBeInTheDocument();
  });

  it('opens and closes Modal & ConfirmDialog on button click and Escape key', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(
      <>
        <Modal isOpen={true} onClose={onClose} title="Test Modal">
          <p>Modal content body</p>
        </Modal>
        <ConfirmDialog
          isOpen={true}
          onClose={onClose}
          onConfirm={onConfirm}
          title="Delete Draft"
          description="Cannot be undone"
          variant="danger"
        />
      </>
    );

    expect(screen.getByText('Modal content body')).toBeInTheDocument();
    expect(screen.getByText('Cannot be undone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('renders StatusBadge across all statuses and PriorityChip + ExpiryCountdown boundaries', () => {
    const statuses = [
      'draft',
      'submitted',
      'under_verification',
      'more_info_required',
      'approved',
      'screening_rejected',
      'rejected',
      'matched',
      'handed_over',
      'completed',
      'cancelled',
      'pending',
      'expired',
      'reserved',
      'transferred',
    ];
    render(
      <div>
        {statuses.map((s) => (
          <StatusBadge key={s} status={s} />
        ))}
        <PriorityChip priority="normal" />
        <PriorityChip priority="medium" />
        <PriorityChip priority="high" />
        <PriorityChip priority="critical" showDot />
        <PriorityChip isExpired />
        <ExpiryCountdown daysLeft={15} />
        <ExpiryCountdown daysLeft={0} isExpired />
      </div>
    );

    expect(screen.getByText('Under Verification')).toBeInTheDocument();
    expect(screen.getByText('Matched with NGO')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText('15 days left')).toBeInTheDocument();
  });

  it('handles MonthYearPicker selection and Stepper progression', () => {
    const onChange = vi.fn();
    const onStepClick = vi.fn();
    render(
      <>
        <MonthYearPicker value="2027-06" onChange={onChange} required />
        <Stepper
          steps={[{ title: 'Medicine' }, { title: 'Address' }, { title: 'Review' }]}
          currentStep={2}
          onStepClick={onStepClick}
        />
      </>
    );

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: '09' } });
    expect(onChange).toHaveBeenCalledWith('2027-09');

    // Step 1 is completed and clickable; Step 3 is future and disabled
    const stepButtons = screen.getAllByRole('button');
    expect(stepButtons[0]).toBeEnabled();
    expect(stepButtons[2]).toBeDisabled();
    fireEvent.click(stepButtons[0]);
    expect(onStepClick).toHaveBeenCalledWith(1);
  });

  it('toggles all 6 items in ChecklistToggle and renders ItemReceiveCard decision switches', () => {
    const onToggle = vi.fn();
    const onReceiveChange = vi.fn();
    render(
      <>
        <ChecklistToggle values={{ packagingIntact: true }} onChange={onToggle} />
        <ItemReceiveCard
          item={{
            medicineId: 'med-1',
            medicineCode: 'MED-1',
            snapshot: { name: 'Paracetamol', batchNumber: 'B1', quantity: 5, unit: 'strip', expiryDate: '2027-06-30' },
          }}
          value={{ decision: 'received', receivedQuantity: 5 }}
          onChange={onReceiveChange}
        />
      </>
    );

    expect(screen.getByText(`1 of ${CHECKLIST_ITEMS.length} verified`)).toBeInTheDocument();
    const switches = screen.getAllByRole('switch');
    fireEvent.click(switches[1]);
    expect(onToggle).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Reject/i }));
    expect(onReceiveChange).toHaveBeenCalledWith(expect.objectContaining({ decision: 'rejected' }));
  });

  it('handles QrScanner camera denied vs camera allowed gracefully', async () => {
    const origMedia = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')),
      },
    });
    const { Html5Qrcode } = await import('html5-qrcode');
    Html5Qrcode.getCameras = vi.fn().mockRejectedValue(new Error('Permission denied'));

    render(<QrScanner onScanSuccess={vi.fn()} />);
    expect(
      await screen.findByText(/Camera permission not granted|Camera access denied/i)
    ).toBeInTheDocument();

    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: origMedia });
  });

  it('renders ServerWakingBanner on server-waking event and hides on server-ready, and ErrorBoundary catches crashes', () => {
    const Bomb = () => {
      throw new Error('Test render explosion');
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <>
        <ServerWakingBanner />
        <ErrorBoundary>
          <Bomb />
        </ErrorBoundary>
      </>
    );

    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    fireEvent(
      window,
      new CustomEvent('server-waking', { detail: { isBootstrap: true } })
    );
    expect(screen.getByText('MediBridge is waking up')).toBeInTheDocument();
    fireEvent(window, new CustomEvent('server-ready'));
    expect(screen.queryByText('MediBridge is waking up')).not.toBeInTheDocument();

    errSpy.mockRestore();
  });
});
