import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Lock,
  User as UserIcon,
  Mail,
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  MessageCircle,
  Copy,
  Check,
  ShoppingBag
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, Purchase } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { PolicyType } from '../common/PolicyModal';
import {
  createBackendPaymentOrder,
  verifyBackendPayment,
  recordPendingOrder,
  recordFailedOrder,
  fulfillVerifiedPurchase
} from '../../services/orderService';
import { isAndroidWebViewApp, openExternalDriveInAndroid, triggerFileDownload } from '../../services/downloadService';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if (window.Razorpay) return resolve(true);

    const checkInterval = setInterval(() => {
      if (window.Razorpay) {
        clearInterval(checkInterval);
        resolve(true);
      }
    }, 150);

    const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => {
        clearInterval(checkInterval);
        resolve(Boolean(window.Razorpay));
      };
      script.onerror = () => {
        clearInterval(checkInterval);
        resolve(false);
      };
      document.body.appendChild(script);
    }

    setTimeout(() => {
      clearInterval(checkInterval);
      resolve(Boolean(window.Razorpay));
    }, 5000);
  });
}

interface CheckoutViewProps {
  product: Product | null;
  onBack: () => void;
  onSuccess: (purchase: Purchase) => void;
  onRequireAuth: () => void;
  onOpenPolicy?: (type: PolicyType) => void;
  onNavigateToPurchases?: () => void;
}

type CheckoutStep = 'review' | 'processing' | 'success' | 'failed';

const FALLBACK_COVER =
  'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=800&q=80';

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  product,
  onBack,
  onSuccess,
  onRequireAuth,
  onOpenPolicy,
  onNavigateToPurchases
}) => {
  const { user, profile } = useAuth();

  const [step, setStep] = useState<CheckoutStep>('review');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [completedPurchase, setCompletedPurchase] = useState<Purchase | null>(null);
  const [lastPaymentId, setLastPaymentId] = useState<string>('');
  const [isDomainMismatch, setIsDomainMismatch] = useState<boolean>(false);
  const [failedOrderId, setFailedOrderId] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);
  const [imgSrc, setImgSrc] = useState<string>(product?.coverImagePath || FALLBACK_COVER);

  useEffect(() => {
    setImgSrc(product?.coverImagePath || FALLBACK_COVER);
  }, [product?.id, product?.coverImagePath]);

  // Pre-fill user information if authenticated
  useEffect(() => {
    if (user) {
      setCustomerEmail(user.email || '');
      setCustomerName(profile?.displayName || user.displayName || '');
      if (profile?.phoneNumber) {
        setPhoneNumber(profile.phoneNumber.replace('+91', '').trim());
      }
    }
  }, [user, profile]);

  if (!product) {
    return (
      <div className="w-full max-w-2xl mx-auto px-4 py-12 text-center space-y-3">
        <h2 className="text-lg font-bold text-stone-900">No product selected for checkout</h2>
        <p className="text-stone-500 text-xs">
          Please select a study material from the notes catalog before proceeding to checkout.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
        >
          Browse Educational Notes
        </button>
      </div>
    );
  }

  const sellingPrice = (product.sellingPricePaise || 0) / 100;
  const originalPrice = (product.originalPricePaise || 0) / 100;
  const discountAmount = Math.max(0, originalPrice - sellingPrice);

  const validatePhone = (p: string) => {
    const cleaned = p.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleaned)) {
      setPhoneError('Enter a valid 10-digit mobile number');
      return false;
    }
    setPhoneError(null);
    return true;
  };

  const handleInitiatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);

    if (!user) {
      if (onRequireAuth) {
        onRequireAuth();
      }
      return;
    }

    if (!validatePhone(phoneNumber)) {
      return;
    }

    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded) {
      setGeneralError('Could not load the Razorpay payment gateway. Please check your internet connection.');
      return;
    }

    setStep('processing');

    const cleanedPhone = phoneNumber.replace(/\D/g, '');
    const orderSummaryId = `ORD-${Date.now().toString().slice(-8)}`;

    try {
      // 1. Create order on secure backend
      const backendOrderResponse = await createBackendPaymentOrder({
        productId: product.id,
        productTitle: product.title,
        amountPaise: product.sellingPricePaise,
        studentInfo: {
          name: (customerName || user.displayName || 'MKR Student').trim(),
          email: user.email || customerEmail || '',
          phoneNumber: cleanedPhone
        }
      });

      const orderId = backendOrderResponse.receipt || orderSummaryId;
      const razorpayOrderId = backendOrderResponse.orderId;
      const keyId = backendOrderResponse.keyId;

      if (!razorpayOrderId || !keyId) {
        throw new Error('Payment server returned an incomplete Razorpay order configuration.');
      }

      // 2. Record pending order in Firestore
      await recordPendingOrder({
        id: orderId,
        uid: user.uid,
        studentName: (customerName || user.displayName || 'MKR Student').trim(),
        studentEmail: user.email || customerEmail || '',
        studentPhone: cleanedPhone,
        productId: product.id,
        productTitleSnapshot: product.title,
        amountPaise: backendOrderResponse.amount || product.sellingPricePaise,
        currency: 'INR',
        razorpayOrderId
      });

      // 3. Initialize Razorpay Checkout
      const options: any = {
        key: keyId,
        amount: backendOrderResponse.amount || product.sellingPricePaise,
        currency: 'INR',
        name: 'MKR Academy',
        description: `Access to ${product.title}`.substring(0, 40),
        order_id: razorpayOrderId,
        prefill: {
          name: (customerName || user.displayName || '').trim(),
          email: user.email || customerEmail || '',
          contact: `+91${cleanedPhone}`
        },
        theme: {
          color: '#b91c1c'
        },
        webview_intent: true,
        modal: {
          ondismiss: () => {
            setStep('review');
          }
        },
        handler: async (response: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          let backendVerified = false;
          try {
            setStep('processing');

            const rzpPaymentId = response?.razorpay_payment_id;
            const rzpOrderId = response?.razorpay_order_id || razorpayOrderId;
            const rzpSignature = response?.razorpay_signature;

            if (!rzpPaymentId || !rzpOrderId || !rzpSignature) {
              throw new Error('Payment verification failed: Missing Razorpay signature details.');
            }

            // 4. Verify payment signature on backend BEFORE granting purchase access
            const verifyResult = await verifyBackendPayment({
              orderId,
              razorpayOrderId: rzpOrderId,
              razorpayPaymentId: rzpPaymentId,
              razorpaySignature: rzpSignature,
              productId: product.id,
              studentId: user.uid
            });

            if (verifyResult.verified) {
              backendVerified = true;
              // 5. Fulfill purchase in Firestore (idempotent if backend already persisted it)
              const purchase = await fulfillVerifiedPurchase({
                orderId: verifyResult.orderId || orderId,
                uid: user.uid,
                productId: product.id,
                productTitle: product.title,
                coverImagePath: product.coverImagePath,
                driveFileLink: product.driveFileLink || '',
                pdfStoragePath: product.pdfStoragePath || '',
                pdfList: product.pdfList || [],
                razorpayPaymentId: rzpPaymentId,
                razorpayOrderId: rzpOrderId,
                razorpaySignature: rzpSignature,
                amountPaise: backendOrderResponse.amount || product.sellingPricePaise,
                verifiedPurchaseFromServer: verifyResult.purchase
              });

              setLastPaymentId(rzpPaymentId);
              setCompletedPurchase(purchase);
              setStep('success');
              onSuccess(purchase);

              try {
                confetti({
                  particleCount: 100,
                  spread: 70,
                  origin: { y: 0.6 }
                });
              } catch {
                // Ignore canvas error
              }
            } else {
              throw new Error(verifyResult.error || 'Payment signature verification failed.');
            }
          } catch (err: any) {
            console.error('Payment verification failed:', err);
            if (!backendVerified) {
              await recordFailedOrder(orderId, err.message);
            }
            setGeneralError(err.message || 'Payment verification failed. If your money was deducted, our team will assist you immediately.');
            setStep('failed');
          }
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', async (resp: any) => {
        console.error('Razorpay payment failed:', resp.error);
        await recordFailedOrder(orderId, resp.error?.description || 'Payment failed');

        const isDomainError =
          resp.error?.reason === 'payment_risk_check_failed' ||
          resp.error?.description?.toLowerCase().includes('registered website') ||
          resp.error?.description?.toLowerCase().includes('website does not match');

        setIsDomainMismatch(Boolean(isDomainError));
        setFailedOrderId(orderId);
        setGeneralError(
          isDomainError
            ? 'Razorpay Live Risk Check: Payment blocked as website domain does not match your registered website(s) in Razorpay Dashboard.'
            : (resp.error?.description || 'Transaction declined by bank or card issuer.')
        );
        setStep('failed');
      });
      rzp.open();
    } catch (err: any) {
      console.error('Checkout initiation failed:', err);
      setGeneralError(err.message || 'Could not initialize payment session.');
      setStep('review');
    }
  };

  return (
    <div className="w-full bg-stone-50 py-2.5 sm:py-4 pb-24 animate-in fade-in duration-150">
      <div className="w-full max-w-2xl mx-auto px-3 sm:px-5 space-y-2.5">
        {/* Compact Checkout Header */}
        <div className="flex items-center justify-between pb-1.5 border-b border-stone-200/80">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center space-x-1.5 text-stone-700 hover:text-red-700 font-bold text-xs px-2.5 py-1.5 rounded-lg hover:bg-stone-200/70 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center space-x-1.5 text-[11px] font-bold text-stone-600">
            <Lock className="w-3.5 h-3.5 text-emerald-600" />
            <span>Secure Checkout</span>
          </div>
        </div>

        {/* STEP: PROCESSING */}
        {step === 'processing' && (
          <div className="bg-white rounded-2xl p-8 text-center space-y-3 border border-stone-200 shadow-xs">
            <Loader2 className="w-10 h-10 text-red-700 animate-spin mx-auto" />
            <h3 className="text-base font-extrabold text-stone-900">Verifying Payment with Bank...</h3>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              Please do not close or refresh this page while Razorpay validates your order.
            </p>
          </div>
        )}

        {/* STEP: SUCCESS */}
        {step === 'success' && completedPurchase && (
          <div className="bg-white rounded-2xl p-5 sm:p-7 border border-emerald-200 text-center space-y-4 shadow-xs">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                Payment Successful
              </span>
              <h2 className="text-xl font-extrabold text-stone-900">
                Access Granted!
              </h2>
              <p className="text-stone-600 text-xs max-w-md mx-auto">
                <strong>{product.title}</strong> is unlocked in your student account.
              </p>
            </div>

            <div className="bg-stone-50 rounded-xl p-3.5 border border-stone-200 text-left text-xs space-y-1.5 font-mono">
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Order ID:</span>
                <span className="font-bold text-stone-800 truncate">{completedPurchase.orderId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Payment ID:</span>
                <span className="font-bold text-stone-800 truncate">{lastPaymentId || completedPurchase.orderId}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-stone-500">Paid:</span>
                <span className="font-bold text-emerald-700 font-sans">₹{sellingPrice}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              {(completedPurchase.driveFileLink ||
                product.driveFileLink ||
                (completedPurchase.pdfList && completedPurchase.pdfList.length > 0) ||
                (product.pdfList && product.pdfList.length > 0)) && (
                isAndroidWebViewApp() ? (
                  <button
                    type="button"
                    onClick={() =>
                      openExternalDriveInAndroid(
                        completedPurchase.driveFileLink ||
                          product.driveFileLink ||
                          completedPurchase.pdfList?.[0]?.driveUrl ||
                          product.pdfList?.[0]?.driveUrl
                      )
                    }
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-extrabold text-xs shadow-sm flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open in Drive</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      triggerFileDownload(
                        product,
                        !completedPurchase.driveFileLink && !product.driveFileLink
                          ? (completedPurchase.pdfList?.[0] || product.pdfList?.[0])
                          : undefined
                      )
                    }
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-extrabold text-xs shadow-sm flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Notes Now</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToPurchases) {
                    onNavigateToPurchases();
                  } else {
                    onBack();
                  }
                }}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
              >
                <span>My Purchases</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* STEP: FAILED */}
        {step === 'failed' && (
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200 space-y-4 shadow-xs">
            {isDomainMismatch ? (
              <div className="space-y-4">
                <div className="text-center space-y-1.5">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-extrabold text-stone-900">Website Domain Whitelist Required</h2>
                  <p className="text-stone-600 text-xs leading-relaxed">
                    Add this website URL to your Razorpay Dashboard allowed websites list, or pay via WhatsApp activation.
                  </p>
                </div>

                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 text-xs flex items-center justify-between gap-2">
                  <span className="truncate font-mono">{typeof window !== 'undefined' ? window.location.origin : ''}</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        navigator.clipboard?.writeText(window.location.origin);
                        setCopiedUpi(true);
                        setTimeout(() => setCopiedUpi(false), 2000);
                      }
                    }}
                    className="px-2.5 py-1 bg-white border border-stone-200 rounded-lg text-[10px] font-bold flex items-center space-x-1 shrink-0 cursor-pointer"
                  >
                    {copiedUpi ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <a
                  href={`https://wa.me/919864012345?text=${encodeURIComponent(
                    `Hello MKR Academy, I would like to get "${product.title}" (Amount: ₹${sellingPrice}). Order Ref: ${failedOrderId || product.id.slice(0, 8)}.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs flex items-center justify-center space-x-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Activate via WhatsApp</span>
                </a>

                <div className="flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep('review')}
                    className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={onBack}
                    className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center space-y-4 py-2">
                <div className="w-14 h-14 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-7 h-7" />
                </div>

                <div className="space-y-1">
                  <h2 className="text-lg font-extrabold text-stone-900">Payment Unsuccessful</h2>
                  <p className="text-red-700 font-semibold text-xs max-w-md mx-auto">
                    {generalError || 'The transaction could not be completed.'}
                  </p>
                  <p className="text-stone-500 text-[11px] max-w-md mx-auto">
                    Any debited amount is automatically refunded by your bank within 24-48 hours.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep('review')}
                    className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Payment</span>
                  </button>
                  <button
                    type="button"
                    onClick={onBack}
                    className="px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP: COMPACT SINGLE-CARD CHECKOUT */}
        {step === 'review' && (
          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-stone-200 shadow-xs space-y-3.5">
            {/* Compact Product & Price Strip */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-stone-100">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={imgSrc}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (imgSrc !== FALLBACK_COVER) setImgSrc(FALLBACK_COVER);
                  }}
                  className="w-13 h-13 object-cover rounded-xl border border-stone-200 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-red-700 truncate">
                    {product.classLevel} · {product.subject}
                  </p>
                  <h2 className="text-xs sm:text-sm font-extrabold text-stone-900 line-clamp-1">
                    {product.title}
                  </h2>
                  <p className="text-[11px] text-stone-500">
                    Instant PDF · Lifetime Access
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-lg sm:text-xl font-black text-red-700 tabular-nums leading-none">
                  ₹{sellingPrice}
                </p>
                {originalPrice > sellingPrice && (
                  <p className="text-[11px] text-stone-400 line-through tabular-nums mt-0.5">
                    ₹{originalPrice}
                  </p>
                )}
              </div>
            </div>

            {generalError && (
              <div className="bg-red-50 border border-red-200 p-2.5 rounded-xl flex items-start space-x-2 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{generalError}</span>
              </div>
            )}

            {/* Compact Verification Form (Submitted via Fixed Floating Buy Now Bar) */}
            <form id="mkr-checkout-form" onSubmit={handleInitiatePayment} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-stone-800 mb-1">
                    Mobile Number <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-stone-400 font-mono text-xs">+91</span>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={phoneNumber}
                      onChange={(e) => {
                        setPhoneNumber(e.target.value);
                        if (phoneError) validatePhone(e.target.value);
                      }}
                      placeholder="10-digit mobile number"
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl pl-11 pr-3 py-2 text-xs font-mono text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  {phoneError && (
                    <p className="text-[10px] text-red-600 mt-1">{phoneError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-800 mb-1">
                    Student Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Your Full Name"
                      className="w-full bg-stone-50 border border-stone-300 rounded-xl pl-8 pr-3 py-2 text-xs text-stone-900 focus:bg-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-800 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    disabled={Boolean(user)}
                    value={user?.email || customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="your.email@example.com"
                    className="w-full bg-stone-100 border border-stone-200 rounded-xl pl-8 pr-3 py-2 text-xs text-stone-600 cursor-not-allowed"
                  />
                </div>
              </div>
            </form>

            {/* Concise 1-Line Price, Payment Methods & Legal Summary */}
            <div className="pt-2.5 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px] text-stone-500">
              <span>
                UPI (GPay, PhonePe, Paytm) · Cards · NetBanking
              </span>
              <span>
                Agree to{' '}
                <button
                  type="button"
                  onClick={() => onOpenPolicy?.('terms')}
                  className="underline hover:text-stone-800 cursor-pointer"
                >
                  Terms
                </button>{' '}
                &{' '}
                <button
                  type="button"
                  onClick={() => onOpenPolicy?.('refund')}
                  className="underline hover:text-stone-800 cursor-pointer"
                >
                  Refund Policy
                </button>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Fixed Floating Bottom Buy Now Bar during Review Step */}
      {step === 'review' && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] px-3 sm:px-6 py-2.5 pb-safe">
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Total Payable
              </p>
              <div className="flex items-baseline space-x-2">
                <span className="text-lg sm:text-xl font-black text-stone-900 tabular-nums">
                  ₹{sellingPrice}
                </span>
                {discountAmount > 0 && (
                  <span className="text-[11px] font-bold text-emerald-700">
                    Save ₹{discountAmount}
                  </span>
                )}
              </div>
            </div>

            <button
              type="submit"
              form="mkr-checkout-form"
              className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-extrabold text-xs sm:text-sm shadow-md flex items-center space-x-2 transition-all cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{user ? `Buy Now · ₹${sellingPrice}` : `Sign In & Buy ₹${sellingPrice}`}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
