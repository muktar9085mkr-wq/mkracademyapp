import React, { useState } from 'react';
import {
  ArrowLeft,
  FileText,
  Download,
  ShieldCheck,
  Sparkles,
  ExternalLink,
  Lock,
  ListOrdered,
  Share2,
  Eye,
  Check,
  ShoppingCart
} from 'lucide-react';
import { Product } from '../../types';
import { getProductPdfList } from '../../services/productService';
import { useAuth } from '../../context/AuthContext';
import {
  shareOrCopyProduct,
  storePendingDownload,
  triggerFileDownload,
  openPdfPreview,
  recordDownloadEvent,
  isAndroidWebViewApp
} from '../../services/downloadService';

interface ProductDetailsViewProps {
  product: Product | null;
  isPurchased?: boolean;
  onBack: () => void;
  onBuyNow: (product: Product) => void;
  onDownloadNotes?: (product: Product) => void;
  onRequireAuth?: () => void;
  onNavigate?: (view: string, filterParam?: any) => void;
}

const FALLBACK_COVER =
  'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=800&q=80';

export const ProductDetailsView: React.FC<ProductDetailsViewProps> = ({
  product,
  isPurchased = false,
  onBack,
  onBuyNow,
  onRequireAuth
}) => {
  const { user } = useAuth();
  const isAndroidApp = isAndroidWebViewApp();
  const [copied, setCopied] = useState<boolean>(false);
  const [imgSrc, setImgSrc] = useState<string>(product?.coverImagePath || FALLBACK_COVER);

  React.useEffect(() => {
    setImgSrc(product?.coverImagePath || FALLBACK_COVER);
  }, [product?.id, product?.coverImagePath]);

  if (!product) {
    return (
      <div className="w-full max-w-3xl mx-auto px-4 py-12 text-center space-y-3">
        <h2 className="text-lg font-bold text-stone-900">Study material not found</h2>
        <p className="text-stone-500 text-xs">
          The requested study material may have been moved or is currently unavailable.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
        >
          Return to Browse Notes
        </button>
      </div>
    );
  }

  const originalPrice = (product.originalPricePaise || 0) / 100;
  const sellingPrice = (product.sellingPricePaise || 0) / 100;
  const discountPercent =
    originalPrice > sellingPrice
      ? Math.round(((originalPrice - sellingPrice) / originalPrice) * 100)
      : 0;

  const isFree = Boolean(product.isFree || sellingPrice === 0);
  const isUnlocked = Boolean(isPurchased || isFree);
  const pdfs = getProductPdfList(product);

  const getPdfPageLabel = (pdf: { pageCount?: number } | any): string => {
    const explicitPages = Number(pdf?.pageCount);
    if (Number.isFinite(explicitPages) && explicitPages > 0) {
      return `${explicitPages} Pages`;
    }
    const totalPages = Number(product.pageCount);
    if (Number.isFinite(totalPages) && totalPages > 0) {
      if (pdfs.length === 1) {
        return `${totalPages} Pages`;
      }
      return `~${Math.max(1, Math.round(totalPages / pdfs.length))} Pages`;
    }
    return product.fileType || 'PDF Document';
  };

  const handleShare = async () => {
    const res = await shareOrCopyProduct(product);
    if (res.action === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handlePreviewPdf = (pdf?: { driveUrl: string }) => {
    const url = pdf?.driveUrl || product.driveFileLink;
    if (url) {
      openPdfPreview(url);
    }
  };

  const handleDownloadPdf = (pdf?: { id: string; name: string; driveUrl: string }) => {
    if (isFree && !user) {
      storePendingDownload(product, pdf);
      if (onRequireAuth) {
        onRequireAuth();
      }
      return;
    }

    if (isUnlocked) {
      triggerFileDownload(product, pdf);
      recordDownloadEvent(product, pdf, isFree);
    } else {
      onBuyNow(product);
    }
  };

  return (
    <>
    <div className="w-full bg-stone-50 py-2.5 sm:py-4 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] sm:pb-28">
      <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 space-y-2.5">
        {/* Compact Top Bar */}
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-stone-200/80">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center space-x-1.5 text-stone-700 hover:text-red-700 font-bold text-xs px-2.5 py-1.5 rounded-lg hover:bg-stone-200/70 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <p className="text-[11px] font-semibold text-stone-500 truncate">
            {product.classLevel} · {product.subject} · {product.medium}
          </p>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center space-x-1 text-stone-600 hover:text-red-700 font-bold text-[11px] px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 hover:border-red-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            aria-label="Share note link"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Share</span>
              </>
            )}
          </button>
        </div>

        {/* Single-Screen Crisp White Details Card */}
        <div className="bg-white rounded-2xl border border-stone-200 shadow-xs p-3.5 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            {/* Left: Cover Thumbnail + Compact Price & Format Summary */}
            <div className="md:col-span-4 space-y-2.5">
              <div className="relative rounded-xl overflow-hidden bg-stone-100 border border-stone-200">
                <img
                  src={imgSrc}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (imgSrc !== FALLBACK_COVER) setImgSrc(FALLBACK_COVER);
                  }}
                  className="w-full h-36 sm:h-44 object-cover"
                />
                {isFree ? (
                  <span className="absolute top-2 left-2 bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center space-x-1 shadow-xs">
                    <Sparkles className="w-3 h-3" />
                    <span>100% FREE</span>
                  </span>
                ) : discountPercent > 0 ? (
                  <span className="absolute top-2 left-2 bg-red-700 text-white text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs tabular-nums">
                    {discountPercent}% OFF
                  </span>
                ) : null}
              </div>

              {/* Compact Pricing Box */}
              <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/90 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  {isFree ? (
                    <span className="text-2xl font-black text-emerald-700">FREE</span>
                  ) : (
                    <div className="flex items-baseline space-x-2">
                      <span className="text-2xl font-black text-stone-900 tabular-nums">
                        ₹{sellingPrice}
                      </span>
                      {originalPrice > sellingPrice && (
                        <span className="text-xs text-stone-400 line-through font-semibold tabular-nums">
                          ₹{originalPrice}
                        </span>
                      )}
                    </div>
                  )}
                  <span className="text-[11px] font-bold text-emerald-700 flex items-center space-x-1 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Instant PDF</span>
                  </span>
                </div>

                <p className="text-[11px] text-stone-600 font-medium">
                  {product.pageCount ? `${product.pageCount} Pages` : 'Complete'} · {product.fileType || 'Printable PDF'} · Lifetime Access
                </p>
              </div>
            </div>

            {/* Right: Title, Key Metadata, Concise Description & Chapter List */}
            <div className="md:col-span-8 space-y-2.5 min-w-0">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                  {product.examTarget || product.classLevel} · {product.subject} · {product.medium}
                </p>
                <h1 className="text-base sm:text-xl font-extrabold text-stone-900 leading-snug mt-0.5">
                  {product.title}
                </h1>
                {product.shortDescription && (
                  <p className="text-xs text-stone-600 mt-1 line-clamp-2">
                    {product.shortDescription}
                  </p>
                )}
              </div>

              {/* Compact Full Description */}
              {product.description && (
                <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/80 max-h-24 sm:max-h-28 overflow-y-auto text-xs text-stone-700 leading-relaxed whitespace-pre-line">
                  {product.description}
                </div>
              )}

              {/* Compact Horizontal Included PDFs List */}
              {pdfs.length > 0 && (
                <div className="space-y-2 pt-0.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-stone-900 flex items-center space-x-1.5">
                      <ListOrdered className="w-3.5 h-3.5 text-red-700 shrink-0" />
                      <span>Included PDFs ({pdfs.length})</span>
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                      {isUnlocked ? 'Unlocked' : 'All unlock on 1 payment'}
                    </span>
                  </div>

                  <div
                    className={`flex flex-col gap-2 ${
                      pdfs.length > 4 ? 'max-h-[340px] overflow-y-auto pr-1' : ''
                    }`}
                  >
                    {pdfs.map((pdf, idx) => {
                      const entryCover = (pdf as any)?.coverImagePath || imgSrc;
                      return (
                        <div
                          key={pdf.id || idx}
                          className="flex items-start sm:items-center gap-2 sm:gap-2.5 p-2 sm:p-2.5 rounded-xl bg-stone-50/90 hover:bg-white border border-stone-200 hover:border-red-200 transition-colors min-w-0"
                        >
                          {/* 1. Numbered Badge (01, 02, 03) + 2. PDF Cover Thumbnail */}
                          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                            <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-red-50 border border-red-200/80 text-red-700 font-bold text-[10px] sm:text-[11px] flex items-center justify-center font-mono tabular-nums shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div className="w-9 h-11 sm:w-10 sm:h-12 rounded-lg overflow-hidden bg-white border border-stone-200 shadow-2xs shrink-0">
                              <img
                                src={entryCover}
                                alt={pdf.name}
                                referrerPolicy="no-referrer"
                                onError={() => {
                                  if (imgSrc !== FALLBACK_COVER) setImgSrc(FALLBACK_COVER);
                                }}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </div>

                          {/* 3. Subject Name + 4. Page Count + 5. Preview & 6. Download Actions */}
                          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3">
                            <div className="min-w-0">
                              <h3
                                className="text-xs sm:text-[13px] font-bold text-stone-900 leading-snug line-clamp-1"
                                title={pdf.name}
                              >
                                {pdf.name}
                              </h3>
                              <p className="text-[11px] text-stone-500 font-medium mt-0.5 flex items-center gap-1.5 truncate tabular-nums">
                                <span>{getPdfPageLabel(pdf)}</span>
                                {product.subject && (
                                  <>
                                    <span className="text-stone-300" aria-hidden="true">·</span>
                                    <span className="truncate">{product.subject}</span>
                                  </>
                                )}
                              </p>
                            </div>

                            {isUnlocked ? (
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handlePreviewPdf(pdf)}
                                  className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-stone-100 border border-stone-300 text-stone-700 hover:text-stone-900 font-bold text-[11px] transition-colors cursor-pointer whitespace-nowrap"
                                  title="Preview PDF"
                                  aria-label={`Preview ${pdf.name}`}
                                >
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                  <span>Preview</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadPdf(pdf)}
                                  className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-bold text-[11px] shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                                  title="Download PDF"
                                  aria-label={`Download ${pdf.name}`}
                                >
                                  <Download className="w-3.5 h-3.5 shrink-0" />
                                  <span>Download PDF</span>
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center shrink-0">
                                <span className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-stone-500 text-[11px] font-semibold whitespace-nowrap">
                                  <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                                  <span>Locked</span>
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Concise Trust Line */}
              <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500 font-medium border-t border-stone-100">
                <span className="flex items-center space-x-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Secure Razorpay Checkout</span>
                </span>
                <span>·</span>
                <span className="flex items-center space-x-1">
                  <FileText className="w-3.5 h-3.5 text-stone-400" />
                  <span>SEBA Pattern</span>
                </span>
                <span>·</span>
                <span>One-time payment</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

      {/* Fixed Floating Bottom CTA */}
      {isUnlocked ? (
        <div
          style={{ position: 'fixed', bottom: 0, left: 0, right: 0 }}
          className="z-50 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] px-3 sm:px-6 py-2.5 pb-safe"
        >
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-stone-500 truncate max-w-[180px] sm:max-w-sm">
                {product.title}
              </p>
              {isFree ? (
                <p className="text-base sm:text-lg font-black text-emerald-700 leading-tight">
                  FREE PDF
                </p>
              ) : (
                <div className="flex items-baseline space-x-2">
                  <span className="text-base sm:text-xl font-black text-stone-900 tabular-nums">
                    ₹{sellingPrice}
                  </span>
                  {originalPrice > sellingPrice && (
                    <span className="text-xs text-stone-400 line-through font-semibold tabular-nums">
                      ₹{originalPrice}
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleDownloadPdf()}
              className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs sm:text-sm shadow-md flex items-center space-x-2 transition-all cursor-pointer shrink-0 whitespace-nowrap"
            >
              {isAndroidApp ? (
                <>
                  <ExternalLink className="w-4 h-4" />
                  <span>Open in Drive</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download PDF</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Mobile: Centered, Prominent Floating Deep-Red Gradient Buy Now Button */}
          <div
            style={{
              position: 'fixed',
              bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
              left: 0,
              right: 0
            }}
            className="sm:hidden z-50 px-4 flex justify-center pointer-events-none"
          >
            <button
              type="button"
              onClick={() => onBuyNow(product)}
              className="pointer-events-auto w-full max-w-md min-h-[52px] px-6 py-3.5 rounded-2xl bg-gradient-to-r from-red-800 via-red-700 to-red-600 hover:from-red-900 hover:via-red-800 hover:to-red-700 text-white font-extrabold text-[15px] tracking-wide border border-white/15 shadow-[0_12px_28px_-4px_rgba(127,29,29,0.52),0_4px_12px_rgba(0,0,0,0.18)] hover:shadow-[0_16px_34px_-4px_rgba(127,29,29,0.62)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] active:translate-y-0 flex items-center justify-center gap-2.5 cursor-pointer select-none whitespace-nowrap"
            >
              <ShoppingCart className="w-5 h-5 shrink-0" />
              <span className="tabular-nums">Buy Now — ₹{sellingPrice}</span>
            </button>
          </div>

          {/* Tablet / Desktop: Docked Bottom Purchase Bar */}
          <div
            style={{ position: 'fixed', bottom: 0, left: 0, right: 0 }}
            className="hidden sm:block z-50 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] px-6 py-3 pb-safe"
          >
            <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-stone-500 truncate max-w-md">
                  {product.title}
                </p>
                <div className="flex items-baseline space-x-2">
                  <span className="text-xl font-black text-stone-900 tabular-nums">
                    ₹{sellingPrice}
                  </span>
                  {originalPrice > sellingPrice && (
                    <span className="text-xs text-stone-400 line-through font-semibold tabular-nums">
                      ₹{originalPrice}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onBuyNow(product)}
                className="min-w-[230px] px-7 py-3 rounded-xl bg-gradient-to-r from-red-800 via-red-700 to-red-600 hover:from-red-900 hover:via-red-800 hover:to-red-700 text-white font-extrabold text-sm tracking-wide shadow-[0_8px_22px_-4px_rgba(127,29,29,0.45)] hover:shadow-[0_12px_26px_-4px_rgba(127,29,29,0.55)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97] active:translate-y-0 flex items-center justify-center gap-2.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">Buy Now — ₹{sellingPrice}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
};
