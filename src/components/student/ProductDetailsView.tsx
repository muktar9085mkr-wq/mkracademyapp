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
  ShoppingBag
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
    <div className="w-full bg-stone-50 py-2.5 sm:py-4 pb-24 animate-in fade-in duration-150">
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

              {/* Compact Chapters / Included PDFs */}
              {pdfs.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-900 flex items-center space-x-1.5">
                      <ListOrdered className="w-3.5 h-3.5 text-red-700" />
                      <span>Included PDFs ({pdfs.length})</span>
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700">
                      {isUnlocked ? 'Unlocked' : 'All unlock on 1 payment'}
                    </span>
                  </div>

                  <div className="max-h-28 sm:max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-0.5">
                    {pdfs.map((pdf, idx) => (
                      <div
                        key={pdf.id || idx}
                        className="flex items-center justify-between p-2 rounded-lg bg-stone-50 border border-stone-200 text-xs gap-2"
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          <span className="w-5 h-5 rounded bg-red-100 text-red-700 font-bold text-[10px] flex items-center justify-center font-mono shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-semibold text-stone-800 truncate text-[11px]" title={pdf.name}>
                            {pdf.name}
                          </span>
                        </div>

                        {isUnlocked ? (
                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handlePreviewPdf(pdf)}
                              className="p-1 rounded bg-white border border-stone-200 text-stone-600 hover:text-stone-900 cursor-pointer"
                              title="Preview PDF"
                            >
                              <Eye className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(pdf)}
                              className="px-2 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-bold text-[10px] flex items-center space-x-1 cursor-pointer whitespace-nowrap"
                            >
                              {isAndroidApp ? (
                                <>
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Drive</span>
                                </>
                              ) : (
                                <>
                                  <Download className="w-3 h-3" />
                                  <span>PDF</span>
                                </>
                              )}
                            </button>
                          </div>
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        )}
                      </div>
                    ))}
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

      {/* Fixed Floating Bottom CTA Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] px-3 sm:px-6 py-2.5 pb-safe">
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

          {isUnlocked ? (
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
          ) : (
            <button
              type="button"
              onClick={() => onBuyNow(product)}
              className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-extrabold text-xs sm:text-sm shadow-md flex items-center space-x-2 transition-all cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Buy Now — ₹{sellingPrice}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
