import React, { useState } from 'react';
import { Layers, Send, AlertCircle, Eye, Plus, Trash2, Search } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { Alert } from '../components/ui/Alert';
import { Modal } from '../components/ui/Modal';
import {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from '../components/ui/Table';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';

export const UIComponentsGallery: React.FC = () => {
  const [modalOpen, setModalOpen] = useState(false);
  const [buttonLoading, setButtonLoading] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [inputError, setInputError] = useState('');

  const handleTestClick = () => {
    setButtonLoading(true);
    setTimeout(() => {
      setButtonLoading(false);
    }, 1200);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value);
    if (e.target.value.length > 0 && e.target.value.length < 3) {
      setInputError('Must be at least 3 characters long');
    } else {
      setInputError('');
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Layers className="w-5 h-5 text-brand-600 dark:text-brand-400" />
          Reusable UI Foundation Components
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Standardized UI building blocks designed for mobile, tablet, and desktop dealership
          workflows
        </p>
      </div>

      {/* Buttons */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Buttons & Action Elements</CardTitle>
          <CardDescription>
            Variants, responsive sizes, and interactive loading states
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Primary Action</Button>
            <Button variant="secondary">Secondary Action</Button>
            <Button variant="outline">Outline Action</Button>
            <Button variant="danger" leftIcon={<Trash2 className="w-4 h-4" />}>
              Delete Record
            </Button>
            <Button variant="ghost">Ghost Button</Button>
            <Button
              variant="primary"
              isLoading={buttonLoading}
              onClick={handleTestClick}
              leftIcon={<Send className="w-4 h-4" />}
            >
              Click For Loading State
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button size="sm" variant="primary" leftIcon={<Plus className="w-3.5 h-3.5" />}>
              Small Button
            </Button>
            <Button size="md" variant="primary">
              Medium Button
            </Button>
            <Button size="lg" variant="primary">
              Large Button
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Badges & Status Indicators */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Badges & State Indicators</CardTitle>
          <CardDescription>
            Visual cues for vehicle stock, KYC, and payment verification
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2.5 items-center">
            <Badge variant="success" dot>
              In Stock / Verified
            </Badge>
            <Badge variant="warning" dot>
              Pending Approval
            </Badge>
            <Badge variant="error" dot>
              Payment Overdue
            </Badge>
            <Badge variant="info" dot>
              Financing Approved
            </Badge>
            <Badge variant="neutral">Auto-Rickshaw</Badge>
            <Badge variant="neutral">E-Rickshaw</Badge>
            <Badge variant="neutral" size="sm">
              Sultanpur Branch
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Form Inputs & Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Form Inputs & Validation Handling</CardTitle>
          <CardDescription>Typed inputs with error messaging and icons</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Customer Mobile Number"
            placeholder="e.g. 9876543210"
            helperText="10-digit Indian mobile number starting with 6-9"
            required
          />
          <Input
            label="Search Inventory (Chassis / Motor No.)"
            placeholder="Type chassis number..."
            leftIcon={<Search className="w-4 h-4" />}
            value={inputValue}
            onChange={handleInputChange}
            error={inputError}
          />
          <Input label="Disabled Field" value="Pre-assigned Sultanpur Dealership Branch" disabled />
          <Input
            label="Ex-Showroom Price (INR)"
            type="number"
            placeholder="185000"
            helperText="Price in Indian Rupees"
          />
        </CardContent>
      </Card>

      {/* Alerts */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Alert Banners & Notifications</CardTitle>
          <CardDescription>Clear operational notices with semantic coloring</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Alert variant="info" title="Dealership Single Branch Notice">
            The dealership operates from Sultanpur, Uttar Pradesh. Multi-branch features will be
            available in future expansion.
          </Alert>
          <Alert variant="success" title="Encrypted Storage Ready">
            S3-compatible document storage abstraction is ready for customer Aadhaar/PAN uploads.
          </Alert>
          <Alert variant="warning" title="Document Access Policy">
            Identity documents are stored in private object storage; direct public URL access is
            prohibited.
          </Alert>
          <Alert variant="error" title="Critical Validation Warning">
            Do not enter unmasked Aadhaar or PAN details in plain form text fields.
          </Alert>
        </CardContent>
      </Card>

      {/* Data Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm">Responsive Data Table Foundation</CardTitle>
            <CardDescription>
              Foundation table structure for inventory & transactions
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Eye className="w-3.5 h-3.5" />}
            onClick={() => setModalOpen(true)}
          >
            Open Modal Demo
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Role</TableHeaderCell>
                <TableHeaderCell>Permissions Scope</TableHeaderCell>
                <TableHeaderCell>Target Users</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell className="font-semibold">ADMIN</TableCell>
                <TableCell>Full dealership control, audit logs, user management</TableCell>
                <TableCell>Dealership Owner</TableCell>
                <TableCell>
                  <Badge variant="success" size="sm">
                    Enabled
                  </Badge>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">MANAGER</TableCell>
                <TableCell>Inventory, sales approvals, customer KYC, financing</TableCell>
                <TableCell>Branch Manager</TableCell>
                <TableCell>
                  <Badge variant="success" size="sm">
                    Enabled
                  </Badge>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">STAFF</TableCell>
                <TableCell>Customer registration, document upload, receipt creation</TableCell>
                <TableCell>Sales Executive</TableCell>
                <TableCell>
                  <Badge variant="success" size="sm">
                    Enabled
                  </Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Loading States */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Loading States & Spinners</CardTitle>
          <CardDescription>Smooth feedback for network calls and operations</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-8">
            <LoadingSpinner size="sm" label="Small loader" />
            <LoadingSpinner size="md" label="Medium loader" />
            <LoadingSpinner size="lg" label="Large loader" />
          </div>
        </CardContent>
      </Card>

      {/* Modal Dialog */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Foundation Modal Dialog"
        description="Accessible modal dialog with keyboard navigation and focus management"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={() => setModalOpen(false)}>
              Confirm Action
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
          <p>
            This modal demonstrates the standard dialog component for confirmation prompts, document
            previews, and customer creation forms in upcoming modules.
          </p>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-850 border border-slate-200 dark:border-slate-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" />
            <span>Esc key closes modal. Backdrop click is supported. Accessible by default.</span>
          </div>
        </div>
      </Modal>
    </div>
  );
};
