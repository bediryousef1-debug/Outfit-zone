import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Save,
  Trash2,
  Plus,
  Star,
  Upload,
  Check,
  ChevronRight,
  ChevronLeft,
  Pencil,
  X,
  ExternalLink,
} from 'lucide-react';
import { Category, Product, ProductImage } from '../../types';
import { api } from '../../services/api';
import { uploadProductImage } from '../../lib/supabase';
import { supplierCostFloor } from '../../data/supplierFloors';
import {
  STANDARD_SIZES,
  POPULAR_COLORS,
  splitColorName,
  formatColorComposite,
  getLocalizedColorName,
} from '../../utils/constants';

interface AdminProductEditPageProps {
  productId?: string | null;
  onBack: () => void;
  onSaved: () => void;
}

interface VariantGroup {
  color: string;
  color_hex: string;
  image_url?: string;
  sizes: Record<string, number>;
}

const DEFAULT_COLOR_HEX = '#333333';

export const AdminProductEditPage: React.FC<AdminProductEditPageProps> = ({
  productId,
  onBack,
  onSaved,
}) => {
  const isEditing = Boolean(productId);

  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialImages = useRef<string | undefined>(undefined);
  const initialVariants = useRef<string | undefined>(undefined);

  // Form fields
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [fabricDetails, setFabricDetails] = useState('');
  const [fabricDetailsEn, setFabricDetailsEn] = useState('');
  const [supplierUrl, setSupplierUrl] = useState('');
  const [supplierPrice, setSupplierPrice] = useState('');
  const [supplierCode, setSupplierCode] = useState('');
  const [supplierReference, setSupplierReference] = useState('');
  // The supplier link has its own column now; it used to share fabric_details_en.
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('450');
  const [compareAtPrice, setCompareAtPrice] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [sortOrder, setSortOrder] = useState('');

  // Images state
  const [images, setImages] = useState<
    { id?: string; image_url: string; is_primary: boolean }[]
  >([]);
  const [imageUrlInput, setImageUrlInput] = useState('');

  // Active sizes for this product
  const [availableSizes, setAvailableSizes] = useState<string[]>([
    ...STANDARD_SIZES,
  ]);
  const [newSizeInput, setNewSizeInput] = useState('');

  // Variants grouped by color
  const [variantGroups, setVariantGroups] = useState<VariantGroup[]>([
    {
      color: 'أسود كربوني',
      color_hex: DEFAULT_COLOR_HEX,
      sizes: {
        M: 5,
        L: 8,
        XL: 4,
        '2XL': 2,
        '3XL': 0,
      },
    },
  ]);

  const [existingVariantsMap, setExistingVariantsMap] = useState<
    Record<string, string>
  >({});
  // Keep the live text separate from the numeric stock value so clearing an input stays visually empty while editing.
  const [stockInputDrafts, setStockInputDrafts] = useState<Record<string, string>>({});
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [pendingDeleteProduct, setPendingDeleteProduct] = useState(false);
  const [pendingDeleteVariant, setPendingDeleteVariant] = useState<{ color: string; size: string } | null>(null);
  const [newColorInputAr, setNewColorInputAr] = useState('');
  const [newColorInputEn, setNewColorInputEn] = useState('');
  const [newColorHex, setNewColorHex] = useState(DEFAULT_COLOR_HEX);

  // Rename existing color states
  const [editingColorNameFor, setEditingColorNameFor] = useState<string | null>(
    null
  );
  const [renameAr, setRenameAr] = useState('');
  const [renameEn, setRenameEn] = useState('');

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const cats = await api.getCategories();
        setCategories(cats);

        if (cats.length > 0 && !categoryId) {
          setCategoryId(cats[0].id);
        }

        if (isEditing && productId) {
          const found = await api.getProductById(productId);

          if (found) {
            setName(found.name);
            setNameEn(found.name_en || '');
            setSlug(found.slug);
            setDescription(found.description || '');
            setDescriptionEn(found.description_en || '');
            setFabricDetails(found.fabric_details || '');
            setFabricDetailsEn(found.fabric_details_en || '');
            setSupplierUrl((found as any).supplier_url || '');
            const supplierDetails = await api.adminGetSupplierDetailsForProduct(productId);
            const knownSupplierPrice = supplierDetails?.supplier_price ?? supplierCostFloor(found.slug);
            setSupplierPrice(knownSupplierPrice === null ? '' : String(knownSupplierPrice));
            setSupplierCode(supplierDetails?.supplier_code || '');
            setSupplierReference(supplierDetails?.supplier_reference || '');
            setCategoryId(found.category_id || cats[0]?.id || '');
            setPrice(String(found.price));
            setCompareAtPrice(
              found.compare_at_price
                ? String(found.compare_at_price)
                : ''
            );
            setIsActive(found.is_active);
            setIsFeatured(found.is_featured);
            setIsNew(found.is_new);
            setSortOrder(
              found.sort_order === null || found.sort_order === undefined
                ? ''
                : String(found.sort_order)
            );

            const loadedImages = (found.images || []).map((img) => ({
              id: img.id, image_url: img.image_url, is_primary: img.is_primary,
            }));
            initialImages.current = JSON.stringify(loadedImages);
            setImages(loadedImages);

            // Extract unique sizes and group variants by color
            if (found.variants && found.variants.length > 0) {
              const sizeSet = new Set<string>();

              const grouped: Record<
                string,
                {
                  color_hex: string;
                  image_url?: string;
                  sizes: Record<string, number>;
                }
              > = {};

              const idMap: Record<string, string> = {};

              found.variants.forEach((v) => {
                sizeSet.add(v.size);

                if (!grouped[v.color]) {
                  grouped[v.color] = {
                    color_hex: v.color_hex || DEFAULT_COLOR_HEX,
                    image_url: v.image_url || '',
                    sizes: {},
                  };
                } else if (!grouped[v.color].image_url && v.image_url) {
                  grouped[v.color].image_url = v.image_url;
                }

                grouped[v.color].sizes[v.size] = v.stock_quantity;

                if (v.id) {
                  idMap[`${v.color}___${v.size}`] = v.id;
                }
              });

              if (sizeSet.size > 0) {
                const combined = Array.from(
                  new Set([...STANDARD_SIZES, ...sizeSet])
                );
                setAvailableSizes(combined);
              }

              setExistingVariantsMap(idMap);

              const loadedGroups = Object.entries(grouped).map(([color, data]) => ({
                color,
                color_hex: data.color_hex || DEFAULT_COLOR_HEX,
                image_url: data.image_url || '',
                sizes: data.sizes,
              }));
              initialVariants.current = JSON.stringify(loadedGroups);
              setVariantGroups(loadedGroups);
            }
          }
        }
      } catch (err: any) {
        console.error('Failed to initialize edit form:', err);
        setError(err.message || 'حدث خطأ في تحميل البيانات');
      } finally {
        setIsLoading(false);
      }
    };

    init();
  }, [productId, isEditing]);

  const handleNameChange = (val: string) => {
    setName(val);

    if (!isEditing || !slug) {
      const generated = val
        .trim()
        .toLowerCase()
        .replace(/[^a-zA-Z0-9\u0621-\u064A]+/g, '-')
        .replace(/^-+|-+$/g, '');

      setSlug(
        generated || `product-${Date.now().toString(36)}`
      );
    }
  };

  const handleAddImage = () => {
    if (!imageUrlInput.trim()) return;

    setImages((prev) => [
      ...prev,
      {
        image_url: imageUrlInput.trim(),
        is_primary: prev.length === 0,
      },
    ]);

    setImageUrlInput('');
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImageError(null);
    try {
      const url = await uploadProductImage(file);

      setImages((prev) => [
        ...prev,
        {
          image_url: url,
          is_primary: prev.length === 0,
        },
      ]);
    } catch (err: any) {
      setImageError(err.message || 'فشل رفع الصورة');
    }

    e.target.value = '';
  };

  const setPrimaryImage = (index: number) => {
    setImages((prev) =>
      prev.map((img, idx) => ({
        ...img,
        is_primary: idx === index,
      }))
    );
  };

  const removeImage = (index: number) => {
    setImages((prev) => {
      const next = prev.filter((_, idx) => idx !== index);

      if (
        next.length > 0 &&
        !next.some((img) => img.is_primary)
      ) {
        next[0].is_primary = true;
      }

      return next;
    });
  };

  const moveImage = (
    index: number,
    direction: 'left' | 'right'
  ) => {
    const newIndex =
      direction === 'left' ? index + 1 : index - 1;

    if (newIndex < 0 || newIndex >= images.length) {
      return;
    }

    setImages((prev) => {
      const copy = [...prev];
      const temp = copy[index];

      copy[index] = copy[newIndex];
      copy[newIndex] = temp;

      return copy;
    });
  };

  // Update the visual color assigned to a color group
  const updateColorHex = (
    color: string,
    colorHex: string
  ) => {
    setVariantGroups((prev) =>
      prev.map((group) =>
        group.color === color
          ? {
              ...group,
              color_hex: colorHex,
            }
          : group
      )
    );
  };

  // Update color-specific image
  const updateColorImage = (
    color: string,
    imageUrl: string
  ) => {
    setVariantGroups((prev) =>
      prev.map((group) =>
        group.color === color
          ? {
              ...group,
              image_url: imageUrl,
            }
          : group
      )
    );
  };

  const handleStartRename = (currentColor: string) => {
    const parts = splitColorName(currentColor);
    setRenameAr(parts.ar);
    setRenameEn(parts.en);
    setEditingColorNameFor(currentColor);
  };

  const handleSaveRename = (oldColor: string) => {
    const ar = renameAr.trim();
    const en = renameEn.trim();

    setVariantError(null);
    if (!ar && !en) {
      setVariantError('يرجى كتابة اسم اللون بالعربية أو بالإنجليزية.');
      return;
    }

    const newColor = formatColorComposite(ar, en);

    if (newColor === oldColor) {
      setEditingColorNameFor(null);
      return;
    }

    if (variantGroups.some((g) => g.color === newColor)) {
      setVariantError('يوجد لون آخر مسجل بنفس هذا الاسم.');
      return;
    }

    setVariantGroups((prev) =>
      prev.map((group) =>
        group.color === oldColor
          ? {
              ...group,
              color: newColor,
            }
          : group
      )
    );

    // Update existing variants map
    setExistingVariantsMap((prev) => {
      const nextMap: Record<string, string> = {};

      Object.entries(prev).forEach(([key, varId]) => {
        if (key.startsWith(`${oldColor}___`)) {
          const size = key.split('___')[1];
          nextMap[`${newColor}___${size}`] = varId;
        } else {
          nextMap[key] = varId;
        }
      });

      return nextMap;
    });

    setEditingColorNameFor(null);
  };

  const addColorGroup = () => {
    setVariantError(null);
    const ar = newColorInputAr.trim();
    const en = newColorInputEn.trim();

    if (!ar && !en) {
      setVariantError('يرجى إدخال اسم اللون بالعربية أو بالإنجليزية.');
      return;
    }

    const col = formatColorComposite(ar, en);

    if (
      variantGroups.some(
        (group) => group.color === col
      )
    ) {
      setVariantError('هذا اللون مضاف بالفعل.');
      return;
    }

    const defaultSizes: Record<string, number> = {};

    availableSizes.forEach((size) => {
      defaultSizes[size] = 5;
    });

    // A colourway starts empty on purpose: it should only carry the sizes that
    // colour actually comes in, and the row offers "+ size" for the rest.
    setVariantGroups((prev) => [
      ...prev,
      {
        color: col,
        color_hex: newColorHex || DEFAULT_COLOR_HEX,
        image_url: images[0]?.image_url || '',
        sizes: {},
      },
    ]);

    setNewColorInputAr('');
    setNewColorInputEn('');
    setNewColorHex(DEFAULT_COLOR_HEX);
  };

  const removeColorGroup = (color: string) => {
    setVariantError(null);
    if (variantGroups.length <= 1) {
      setVariantError(
        'يجب الإبقاء على لون واحد على الأقل مع مقاساته.'
      );
      return;
    }

    setVariantGroups((prev) =>
      prev.filter((group) => group.color !== color)
    );
  };

  const addCustomSize = () => {
    setVariantError(null);
    if (!newSizeInput.trim()) return;

    const sz = newSizeInput.trim().toUpperCase();

    if (availableSizes.includes(sz)) {
      setVariantError('هذا المقاس مضاف بالفعل.');
      return;
    }

    setAvailableSizes((prev) => [...prev, sz]);

    setVariantGroups((prev) =>
      prev.map((group) => ({
        ...group,
        sizes: {
          ...group.sizes,
          [sz]: 0,
        },
      }))
    );

    setNewSizeInput('');
  };

  const removeCustomSize = (sizeToRemove: string) => {
    setVariantError(null);
    if (availableSizes.length <= 1) {
      setVariantError(
        'يجب توفر مقاس واحد على الأقل للموديل.'
      );
      return;
    }

    setAvailableSizes((prev) =>
      prev.filter((size) => size !== sizeToRemove)
    );

    setVariantGroups((prev) =>
      prev.map((group) => {
        const nextSizes = { ...group.sizes };

        delete nextSizes[sizeToRemove];

        return {
          ...group,
          sizes: nextSizes,
        };
      })
    );
  };

  const updateSizeStock = (
    color: string,
    size: string,
    count: number
  ) => {
    setVariantGroups((prev) =>
      prev.map((group) => {
        if (group.color !== color) {
          return group;
        }

        return {
          ...group,
          sizes: {
            ...group.sizes,
            [size]: Math.max(0, count),
          },
        };
      })
    );
  };

  const handleConfirmDeleteVariant = async () => {
    if (!pendingDeleteVariant) return;
    const { color, size } = pendingDeleteVariant;
    setPendingDeleteVariant(null);
    setVariantError(null);

    try {
      const key = `${color}___${size}`;
      const varId = existingVariantsMap[key];

      if (varId) {
        await api.adminDeleteVariant(varId);
      }

      setVariantGroups((prev) =>
        prev.map((group) => {
          if (group.color !== color) {
            return group;
          }

          const nextSizes = {
            ...group.sizes,
          };

          delete nextSizes[size];

          return {
            ...group,
            sizes: nextSizes,
          };
        })
      );

      setExistingVariantsMap((prev) => {
        const next = { ...prev };

        delete next[key];

        return next;
      });

      setSuccessNotice('تم حذف المتغير بنجاح');

      setTimeout(() => {
        setSuccessNotice(null);
      }, 3000);
    } catch (err: any) {
      setVariantError(err.message || 'فشل حذف المتغير');
    }
  };

  const handleAddSizeToColor = (
    color: string,
    sizeToAdd: string
  ) => {
    if (!sizeToAdd) return;

    setVariantGroups((prev) =>
      prev.map((group) => {
        if (group.color !== color) {
          return group;
        }

        if (
          group.sizes[sizeToAdd] !== undefined
        ) {
          return group;
        }

        return {
          ...group,
          sizes: {
            ...group.sizes,
            [sizeToAdd]: 0,
          },
        };
      })
    );
  };

  const handleConfirmDeleteProduct = async () => {
    if (!productId) return;
    setPendingDeleteProduct(false);

    try {
      setIsSaving(true);

      await api.adminDeleteProduct(productId);

      onSaved();
    } catch (err: any) {
      setError(err.message || 'فشل حذف المنتج');
      setIsSaving(false);
    }
  };

  const handleSubmit = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();
    setError(null);

    if (
      !name.trim() ||
      !slug.trim() ||
      !price
    ) {
      setError(
        'يرجى استكمال الحقول الإلزامية: اسم المنتج، الرابط (slug)، والسعر.'
      );
      return;
    }

    const supplierPriceValue = supplierPrice.trim() === '' ? null : Number(supplierPrice);
    if (supplierPriceValue !== null && (!Number.isFinite(supplierPriceValue) || supplierPriceValue < 0 || supplierPriceValue > 99999999.99)) {
      setError('يرجى إدخال سعر مورد صحيح بالجنيه أو ترك الخانة فارغة.');
      return;
    }

    if (images.length === 0) {
      setError(
        'يرجى إضافة صورة واحدة على الأقل للموديل.'
      );
      return;
    }

    if (variantGroups.length === 0) {
      setError(
        'يرجى إضافة لون واحد على الأقل للموديل.'
      );
      return;
    }

    setIsSaving(true);

    try {
      // A colour name typed in the inline rename box has to travel with this
      // save. Its own small button is easy to miss, and when it was missed the
      // save rewrote every variant with the old colour and the typed name was
      // silently thrown away.
      const pendingRename = (() => {
        if (!editingColorNameFor) return null;
        const ar = renameAr.trim();
        const en = renameEn.trim();
        if (!ar && !en) return null;
        const next = formatColorComposite(ar, en);
        if (!next || next === editingColorNameFor) return null;
        return { from: editingColorNameFor, to: next };
      })();

      // On a new product the first colour group is the default "أسود كربوني".
      // If the colour was typed into the add-colour fields instead, use it.
      const typedNewColor = (() => {
        if (isEditing) return null;
        const ar = newColorInputAr.trim();
        const en = newColorInputEn.trim();
        if (!ar && !en) return null;
        const next = formatColorComposite(ar, en);
        if (!next) return null;
        return next;
      })();

      const groupsForSave = variantGroups.map((group) => {
        if (pendingRename && group.color === pendingRename.from) {
          return { ...group, color: pendingRename.to };
        }
        if (
          typedNewColor &&
          variantGroups.length === 1 &&
          group.color === 'أسود كربوني'
        ) {
          return { ...group, color: typedNewColor };
        }
        return group;
      });

      const flattenedVariants: {
        color: string;
        color_hex: string;
        image_url?: string;
        size: string;
        stock_quantity: number;
      }[] = [];

      groupsForSave.forEach((group) => {
        Object.entries(group.sizes).forEach(
          ([size, quantity]) => {
            flattenedVariants.push({
              color: group.color,
              color_hex:
                group.color_hex ||
                DEFAULT_COLOR_HEX,
              image_url:
                group.image_url ||
                undefined,
              size,
              stock_quantity:
                Number(quantity) || 0,
            });
          }
        );
      });

      const payload = {
        name: name.trim(),
        name_en: nameEn.trim(),
        slug: slug.trim(),

        description: description.trim(),
        description_en: descriptionEn.trim(),

        fabric_details: fabricDetails.trim(),
        fabric_details_en: fabricDetailsEn.trim(),
        supplier_url: supplierUrl.trim(),

        category_id: categoryId,
        price: Number(price),
        compare_at_price: compareAtPrice
          ? Number(compareAtPrice)
          : null,
        is_active: isActive,
        is_featured: isFeatured,
        is_new: isNew,
        sort_order: sortOrder.trim() === '' ? null : Number(sortOrder),

        images: isEditing && images.length === 0 ? undefined : images.map((img, idx) => ({
          image_url: img.image_url,
          // The storefront switches photos by the colour recorded on each
          // image, so the colour picked in the "colour photo" dropdown has to
          // travel with the image or the colour buttons have nothing to match.
          color:
            groupsForSave.find(
              (group) => group.image_url && group.image_url === img.image_url
            )?.color || null,
          sort_order: idx,
          is_primary: img.is_primary,
        })),

        variants:
          isEditing && initialVariants.current === JSON.stringify(groupsForSave)
            ? undefined
            : flattenedVariants,
      };

      const supplierDetailsPayload = {
        supplier_price: supplierPriceValue,
        supplier_code: supplierCode.trim() || null,
        supplier_reference: supplierReference.trim() || null,
      };

      if (isEditing && productId) {
        await api.adminUpdateProduct(
          productId,
          payload
        );
        await api.adminSaveSupplierDetails(productId, supplierDetailsPayload);
      } else {
        const createdProduct = await api.adminCreateProduct(payload);
        if (createdProduct?.id) {
          await api.adminSaveSupplierDetails(createdProduct.id, supplierDetailsPayload);
        }
      }

      // The save carried the typed colour, so the form now matches the record.
      setVariantGroups(groupsForSave);
      initialVariants.current = JSON.stringify(groupsForSave);
      setEditingColorNameFor(null);
      setNewColorInputAr('');
      setNewColorInputEn('');

      onSaved();
    } catch (err: any) {
      console.error(
        'Failed to save product:',
        err
      );

      setError(
        err.message ||
          'حدث خطأ أثناء حفظ المنتج.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const displayedSupplierPriceValue = supplierPrice.trim() === '' ? supplierCostFloor(slug) : Number(supplierPrice);
  const displayedSupplierPrice = displayedSupplierPriceValue !== null && Number.isFinite(displayedSupplierPriceValue)
    ? displayedSupplierPriceValue
    : null;

  if (isLoading) {
    return (
      <div className="p-12 text-center text-xs text-neutral-400">
        جاري تحميل بيانات الموديل...
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 sm:space-y-8 text-right pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start lg:items-center justify-between gap-4 border-b border-neutral-800 pb-4">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white mb-2 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة لقائمة المنتجات</span>
          </button>

          <h1 className="text-xl sm:text-2xl font-bold text-white break-words">
            {isEditing
              ? `تعديل الموديل: ${name}`
              : 'إضافة موديل ستريت وير جديد'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditing && supplierUrl && (
            <a
              href={supplierUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="افتح صفحة المنتج عند المورد في تبويب جديد"
              className="py-2.5 px-4 bg-emerald-700 hover:bg-emerald-600 border border-emerald-500 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" />
              <span>فتح عند المورد ↗</span>
            </a>
          )}

          {isEditing && !supplierUrl && (
            <div className="flex flex-col items-start sm:items-end gap-0.5">
              <button
                type="button"
                disabled
                title="مفيش رابط مورد محفوظ لهذا الموديل - ضيفه في خانة تفاصيل القماش"
                className="py-2.5 px-4 bg-neutral-900 border border-neutral-800 text-neutral-500 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                <span>فتح عند المورد ↗</span>
              </button>
              <span className="text-[10px] text-neutral-400">مفيش رابط مورد محفوظ</span>
            </div>
          )}

          {isEditing && productId && (
            <button
              type="button"
              onClick={() => setPendingDeleteProduct(true)}
              disabled={isSaving}
              className="py-2.5 px-4 bg-red-950/70 hover:bg-red-900/90 border border-red-800 text-red-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title="حذف هذا الموديل نهائيًا"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف الموديل</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving}
            className="py-2.5 px-6 bg-white hover:bg-neutral-200 text-black font-extrabold text-xs sm:text-sm rounded-xl transition-all flex items-center gap-2 shadow-md disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? 'جاري الحفظ...'
                : 'حفظ الموديل'}
            </span>
          </button>
        </div>
      </div>

      {pendingDeleteProduct && (
        <div className="p-4 rounded-xl bg-red-950/80 border border-red-800 text-red-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>
            هل أنت متأكد من حذف هذا الموديل نهائيًا من قاعدة البيانات؟ لن يتم حذف بيانات الطلبات السابقة المرتبطة به.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleConfirmDeleteProduct}
              disabled={isSaving}
              className="py-1.5 px-3.5 min-h-[34px] rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              تأكيد الحذف
            </button>
            <button
              type="button"
              onClick={() => setPendingDeleteProduct(false)}
              className="py-1.5 px-3.5 min-h-[34px] rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 font-semibold transition-colors cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {successNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-800 text-emerald-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="إغلاق التنبيه"
            className="text-emerald-300 hover:text-white p-1 rounded cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="إغلاق التنبيه"
            className="text-red-300 hover:text-white p-1 rounded cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        {/* 1. Main Details Card */}
        <div className="p-5 sm:p-6 rounded-2xl bg-[#121216] border border-neutral-800 space-y-4">
          <h2 className="text-sm font-bold text-white border-b border-neutral-800/80 pb-2">
            البيانات الأساسية للموديل
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                اسم الموديل{' '}
                <span className="text-red-400">
                  *
                </span>
              </label>

              <input
                type="text"
                required
                placeholder="مثال: تيشيرت Interlock Box Fit - أسود"
                value={name}
                onChange={(e) =>
                  handleNameChange(e.target.value)
                }
                className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                اسم الموديل بالإنجليزية
              </label>

              <input
                type="text"
                dir="ltr"
                placeholder="e.g. Interlock Box Fit T-Shirt - Black"
                value={nameEn}
                onChange={(e) =>
                  setNameEn(e.target.value)
                }
                className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white text-left focus:outline-none focus:border-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                الرابط المختصر (Slug){' '}
                <span className="text-red-400">
                  *
                </span>
              </label>

              <input
                type="text"
                required
                dir="ltr"
                placeholder="interlock-box-fit-black"
                value={slug}
                onChange={(e) =>
                  setSlug(e.target.value)
                }
                className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white text-left focus:outline-none focus:border-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                القسم{' '}
                <span className="text-red-400">
                  *
                </span>
              </label>

              <select
                value={categoryId}
                onChange={(e) =>
                  setCategoryId(e.target.value)
                }
                className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white"
              >
                {categories.map((category) => (
                  <option
                    key={category.id}
                    value={category.id}
                    className="bg-neutral-900 text-white"
                  >
                    {category.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:col-span-2">
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  السعر الحالي (جنيه){' '}
                  <span className="text-red-400">
                    *
                  </span>
                </label>

                <input
                  type="number"
                  required
                  min="0"
                  step="1"
                  value={price}
                  onChange={(e) =>
                    setPrice(e.target.value)
                  }
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-400 mb-1.5">
                  ترتيب الظهور في المتجر
                </label>

                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="اتركه فارغاً ليظهر في الآخر"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-neutral-700 font-mono"
                />

                <p className="mt-1 text-[10px] text-neutral-400 leading-relaxed">
                  الرقم الأصغر يظهر الأول في المتجر. عدّله من هنا أو من عمود «الترتيب» في قائمة الموديلات.
                </p>
              </div>

              <div className="sm:col-span-2 rounded-lg border border-neutral-800 bg-neutral-950/60 p-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      سعر المورد (ج.م)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="99999999.99"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="اختياري"
                      value={supplierPrice}
                      onChange={(e) => setSupplierPrice(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      كود المورد
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={120}
                      placeholder="اختياري"
                      value={supplierCode}
                      onChange={(e) => setSupplierCode(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white text-left focus:outline-none focus:border-neutral-700 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
                      مرجع المخزن
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      placeholder="اختياري"
                      value={supplierReference}
                      onChange={(e) => setSupplierReference(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-neutral-700"
                    />
                  </div>
                </div>
                <p className="mt-2 text-[10px] text-neutral-500">بيانات داخلية للمخزن، لا تظهر للعملاء.</p>
                <div className="mt-3 flex items-center justify-between gap-3 border-t border-neutral-800 pt-3">
                  <span className="text-[11px] text-neutral-400">سعر المورد المسجّل</span>
                  <span className={`font-mono text-sm font-bold ${displayedSupplierPrice !== null && Number(price) <= displayedSupplierPrice ? 'text-red-400' : 'text-neutral-200'}`}>
                    {displayedSupplierPrice === null ? 'غير مسجّل' : `${displayedSupplierPrice} ج.م`}
                  </span>
                </div>
                {displayedSupplierPrice !== null && Number(price) <= displayedSupplierPrice && (
                  <p className="mt-2 text-[11px] font-semibold text-red-400">
                    السعر الحالي عند سعر المورد أو أقل منه — لا تبيع تحته.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-400 mb-1.5">
                  سعر المقارنة (قبل الخصم)
                </label>

                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="اختياري"
                  value={compareAtPrice}
                  onChange={(e) =>
                    setCompareAtPrice(
                      e.target.value
                    )
                  }
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-neutral-700 font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              وصف الموديل والقصة
            </label>

            <textarea
              rows={2}
              value={description}
              onChange={(e) =>
                setDescription(e.target.value)
              }
              placeholder="وصف تفصيلي للقصة والستايل والتنسيق مع البناطيل..."
              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              وصف الموديل والقصة بالإنجليزية
            </label>

            <textarea
              rows={2}
              dir="ltr"
              value={descriptionEn}
              onChange={(e) =>
                setDescriptionEn(e.target.value)
              }
              placeholder="Detailed description of the fit, style and outfit..."
              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white text-left focus:outline-none focus:border-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              تفاصيل الخامة والنسيج (GSM، نوع القطن، الغسيل)
            </label>

            <input
              type="text"
              value={fabricDetails}
              onChange={(e) =>
                setFabricDetails(e.target.value)
              }
              placeholder="مثال: قطن مصري 100% ثقيل كثافة 240 جرام/م² معالج ضد الانكماش..."
              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              تفاصيل الخامة (English)
            </label>

            <input
              type="text"
              dir="ltr"
              value={fabricDetailsEn}
              onChange={(e) =>
                setFabricDetailsEn(e.target.value)
              }
              placeholder="Imported soft nylon blend, treated against pilling..."
              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white text-left focus:outline-none focus:border-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1.5">
              لينك منتج Vendoor (بيظهر في صفحة الأوردر)
            </label>

            <input
              type="text"
              dir="ltr"
              value={supplierUrl}
              onChange={(e) =>
                setSupplierUrl(e.target.value)
              }
              placeholder="https://aff.ven-door.com/product/1234"
              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white text-left focus:outline-none focus:border-white"
            />
          </div>

          {/* Visibility & Flags */}
          <div className="pt-2 border-t border-neutral-800 flex flex-wrap gap-6 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) =>
                  setIsActive(e.target.checked)
                }
                className="w-4 h-4 rounded bg-neutral-900 border-neutral-700 accent-white"
              />
              <span className="text-white font-medium">
                نشط ومعروض بالمتجر للعملاء
              </span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) =>
                  setIsFeatured(e.target.checked)
                }
                className="w-4 h-4 rounded bg-neutral-900 border-neutral-700 accent-white"
              />
              <span className="text-white font-medium">
                عرض في قسم "الأكثر مبيعًا"
              </span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isNew}
                onChange={(e) =>
                  setIsNew(e.target.checked)
                }
                className="w-4 h-4 rounded bg-neutral-900 border-neutral-700 accent-white"
              />
              <span className="text-white font-medium">
                تمييز كـ "وصل حديثًا"
              </span>
            </label>
          </div>
        </div>

        {/* 2. Images Management */}
        <div className="p-5 sm:p-6 rounded-2xl bg-[#121216] border border-neutral-800 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2">
            <div>
              <h2 className="text-sm font-bold text-white">
                صور الموديل ({images.length})
              </h2>

              <p className="text-[11px] text-neutral-400">
                يمكنك إعادة ترتيب الصور باستخدام الأسهم وتعيين الصورة الرئيسية بالنجمة.
              </p>
            </div>
          </div>

          {/* Add Image Inputs */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 flex gap-2 min-w-0">
              <input
                type="text"
                dir="ltr"
                placeholder="أدخل رابط صورة (URL) أو ارفع من جهازك..."
                value={imageUrlInput}
                onChange={(e) =>
                  setImageUrlInput(e.target.value)
                }
                className="flex-1 min-w-0 bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white font-mono"
              />

              <button
                type="button"
                onClick={handleAddImage}
                className="py-2 px-4 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                إضافة
              </button>
            </div>

            <label className="py-2 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg text-xs font-semibold text-neutral-300 hover:text-white flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>
                رفع من الجهاز (Supabase Storage)
              </span>

              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>
          </div>

          {imageError && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs flex items-center justify-between gap-2">
              <span>{imageError}</span>
              <button
                type="button"
                onClick={() => setImageError(null)}
                aria-label="إغلاق التنبيه"
                className="text-red-300 hover:text-white p-1 rounded cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Images preview */}
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 pt-2">
            {images.map((img, idx) => (
              <div
                key={img.id || idx}
                className={`relative aspect-[3/4] rounded-xl overflow-hidden bg-neutral-950 border-2 ${
                  img.is_primary
                    ? 'border-white'
                    : 'border-neutral-800'
                }`}
              >
                <img
                  src={img.image_url}
                  alt={`صورة المنتج ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src.endsWith('/placeholder-product.svg')) return;
                    target.src = '/placeholder-product.svg';
                  }}
                  className="w-full h-full object-cover"
                />

                <div className="absolute top-1.5 right-1.5 flex gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setPrimaryImage(idx)
                    }
                    title={
                      img.is_primary
                        ? 'الصورة الرئيسية'
                        : 'تعيين كصورة رئيسية'
                    }
                    aria-label={
                      img.is_primary
                        ? 'الصورة الرئيسية'
                        : 'تعيين كصورة رئيسية'
                    }
                    className={`p-1 min-w-[28px] min-h-[28px] flex items-center justify-center rounded-md text-xs cursor-pointer ${
                      img.is_primary
                        ? 'bg-white text-black'
                        : 'bg-black/60 text-white hover:bg-black'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      removeImage(idx)
                    }
                    title="حذف الصورة"
                    aria-label="حذف الصورة"
                    className="p-1 min-w-[28px] min-h-[28px] flex items-center justify-center rounded-md bg-black/60 text-red-400 hover:bg-black text-xs cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="absolute bottom-1.5 left-1.5 right-1.5 flex justify-between">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      moveImage(idx, 'right')
                    }
                    title="تحريك للخلف"
                    aria-label="تحريك الصورة للخلف"
                    className="p-1 min-w-[28px] min-h-[28px] flex items-center justify-center rounded bg-black/60 text-white disabled:opacity-30 hover:bg-black text-xs cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={
                      idx === images.length - 1
                    }
                    onClick={() =>
                      moveImage(idx, 'left')
                    }
                    title="تحريك للأمام"
                    aria-label="تحريك الصورة للأمام"
                    className="p-1 min-w-[28px] min-h-[28px] flex items-center justify-center rounded bg-black/60 text-white disabled:opacity-30 hover:bg-black text-xs cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Sizes / Colors / Stock */}
        <div className="p-4 sm:p-6 rounded-2xl bg-[#121216] border border-neutral-800 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2">
            <div>
              <h2 className="text-sm font-bold text-white">
                المقاسات والألوان والمخزون
              </h2>

              <p className="text-[11px] text-neutral-400">
                تحكم في قائمة المقاسات المتاحة لهذا الموديل، وأضف ألوانًا وحدد كمية كل مقاس بدقة.
              </p>
            </div>
          </div>

          {variantError && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs flex items-center justify-between gap-2">
              <span>{variantError}</span>
              <button
                type="button"
                onClick={() => setVariantError(null)}
                aria-label="إغلاق التنبيه"
                className="text-red-300 hover:text-white p-1 rounded cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Custom Size Management */}
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-2">
              المقاسات المفعلة لهذا الموديل:
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {availableSizes.map((size) => (
                <span
                  key={size}
                  className="inline-flex items-center gap-1.5 py-1 px-3 rounded-lg bg-neutral-900 border border-neutral-800 text-xs font-mono font-bold text-white"
                >
                  <span>{size}</span>

                  <button
                    type="button"
                    onClick={() =>
                      removeCustomSize(size)
                    }
                    className="text-neutral-400 hover:text-red-400 p-0.5 cursor-pointer"
                    title={`حذف مقاس ${size}`}
                    aria-label={`حذف مقاس ${size}`}
                  >
                    ×
                  </button>
                </span>
              ))}

              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  placeholder="مقاس جديد (مثال: 3XL)"
                  value={newSizeInput}
                  onChange={(e) =>
                    setNewSizeInput(e.target.value)
                  }
                  className="w-32 bg-neutral-900 border border-neutral-800 rounded-lg py-1 px-2 text-xs text-white focus:outline-none focus:border-white font-mono"
                />

                <button
                  type="button"
                  onClick={addCustomSize}
                  className="py-1 px-2.5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-xs cursor-pointer"
                >
                  + إضافة مقاس
                </button>
              </div>
            </div>
          </div>

          {/* Color Groups */}
          <div className="space-y-4 pt-2 border-t border-neutral-800/60">
            {variantGroups.map((group) => (
              <div
                key={group.color}
                className="p-3 sm:p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 shadow-sm space-y-4"
              >
                {/* Color Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {/* Native color picker */}
                    <input
                      type="color"
                      value={
                        group.color_hex ||
                        DEFAULT_COLOR_HEX
                      }
                      onChange={(e) =>
                        updateColorHex(
                          group.color,
                          e.target.value
                        )
                      }
                      title={`اختيار لون دائرة ${group.color}`}
                      className="w-9 h-9 rounded-lg bg-transparent border border-neutral-700 cursor-pointer p-0.5"
                    />

                    {/* Live preview circle */}
                    <span
                      className="w-5 h-5 rounded-full border border-neutral-600 shadow-inner shrink-0"
                      style={{
                        backgroundColor:
                          group.color_hex ||
                          DEFAULT_COLOR_HEX,
                      }}
                      title={
                        group.color_hex ||
                        DEFAULT_COLOR_HEX
                      }
                    />

                    <div className="flex flex-col">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-xs">
                          اللون: {group.color}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            handleStartRename(group.color)
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-400 hover:text-blue-300 bg-blue-950/40 border border-blue-800/50 px-2 py-0.5 rounded cursor-pointer transition-colors"
                          title="تعديل اسم اللون بالعربية والإنجليزية"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>
                            تغيير الاسم (عربي / English)
                          </span>
                        </button>
                      </div>

                      {/* Display parsed Arabic and English badges */}
                      <div className="flex items-center gap-2 mt-1 text-[11px] flex-wrap">
                        {splitColorName(group.color).ar && (
                          <span className="bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded text-neutral-300">
                            عربي:{' '}
                            <strong className="text-white">
                              {splitColorName(group.color).ar}
                            </strong>
                          </span>
                        )}

                        {splitColorName(group.color).en && (
                          <span
                            className="bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded text-neutral-300"
                            dir="ltr"
                          >
                            EN:{' '}
                            <strong className="text-white">
                              {splitColorName(group.color).en}
                            </strong>
                          </span>
                        )}

                        <span
                          dir="ltr"
                          className="text-[10px] text-neutral-500 font-mono"
                        >
                          {group.color_hex ||
                            DEFAULT_COLOR_HEX}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      removeColorGroup(
                        group.color
                      )
                    }
                    className="text-neutral-400 hover:text-red-400 text-xs p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg cursor-pointer"
                    title="حذف هذا اللون"
                    aria-label={`حذف اللون ${group.color}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Inline Rename Box */}
                {editingColorNameFor === group.color && (
                  <div className="p-3.5 rounded-xl bg-blue-950/20 border border-blue-800/40 space-y-2.5 animate-in fade-in">
                    <div className="text-xs font-bold text-blue-300 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Pencil className="w-3.5 h-3.5" />
                        <span>
                          تعديل اسم اللون باللغتين العربية والإنجليزية
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setEditingColorNameFor(null)
                        }
                        aria-label="إغلاق تعديل اسم اللون"
                        className="text-neutral-400 hover:text-white p-1 rounded cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-neutral-400 mb-1">
                          الاسم بالعربية:
                        </label>

                        <input
                          type="text"
                          value={renameAr}
                          onChange={(e) =>
                            setRenameAr(e.target.value)
                          }
                          placeholder="مثال: أسود كربوني"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-neutral-400 mb-1">
                          الاسم بالإنجليزية (English):
                        </label>

                        <input
                          type="text"
                          dir="ltr"
                          value={renameEn}
                          onChange={(e) =>
                            setRenameEn(e.target.value)
                          }
                          placeholder="e.g. Carbon Black"
                          className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-blue-500 text-left font-sans"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingColorNameFor(null)
                        }
                        className="px-3 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 text-xs rounded-lg transition-colors cursor-pointer"
                      >
                        إلغاء
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleSaveRename(group.color)
                        }
                        className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer shadow-sm"
                      >
                        حفظ وتحديث اسم اللون
                      </button>
                    </div>
                  </div>
                )}

                {/* Color-specific Image Selector */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 rounded-xl bg-neutral-900/90 border border-neutral-800">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-14 rounded-lg overflow-hidden border border-neutral-700 bg-neutral-950 shrink-0 flex items-center justify-center">
                      {group.image_url ? (
                        <img
                          src={group.image_url}
                          alt={group.color}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (target.src.endsWith('/placeholder-product.svg')) return;
                            target.src = '/placeholder-product.svg';
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[10px] text-neutral-400 text-center px-1">
                          بدون صورة
                        </span>
                      )}
                    </div>

                    <div>
                      <span className="text-xs font-bold text-white block">
                        صورة اللون: {group.color}
                      </span>

                      <span className="text-[11px] text-neutral-400">
                        تظهر للعميل فور اختياره هذا اللون في صفحة المنتج
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <select
                      value={group.image_url || ''}
                      onChange={(e) =>
                        updateColorImage(
                          group.color,
                          e.target.value
                        )
                      }
                      className="bg-neutral-950 border border-neutral-800 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-white w-full sm:w-auto"
                    >
                      <option value="">
                        اختر من صور الموديل...
                      </option>

                      {images.map((img, idx) => (
                        <option
                          key={img.image_url || idx}
                          value={img.image_url}
                        >
                          صورة {idx + 1}{' '}
                          {img.is_primary
                            ? '(الرئيسية)'
                            : ''}
                        </option>
                      ))}
                    </select>

                    {group.image_url && (
                      <button
                        type="button"
                        onClick={() =>
                          updateColorImage(
                            group.color,
                            ''
                          )
                        }
                        className="px-2.5 py-1.5 text-xs text-neutral-300 hover:text-red-400 border border-neutral-800 rounded-lg hover:bg-neutral-800 transition-colors shrink-0 cursor-pointer"
                      >
                        إزالة
                      </button>
                    )}
                  </div>
                </div>

                {/* Stock per Size */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  {Object.keys(group.sizes).map(
                    (size) => (
                      <div
                        key={size}
                        className="p-2.5 rounded-lg bg-neutral-900/80 border border-neutral-800 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-white font-bold bg-neutral-800 px-2 py-0.5 rounded text-xs">
                            مقاس {size}
                          </span>

                          {pendingDeleteVariant &&
                          pendingDeleteVariant.color === group.color &&
                          pendingDeleteVariant.size === size ? (
                            <span className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={handleConfirmDeleteVariant}
                                className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold transition-colors cursor-pointer"
                                title={`تأكيد حذف مقاس ${size} من لون ${group.color}`}
                                aria-label={`تأكيد حذف مقاس ${size} من لون ${group.color}`}
                              >
                                تأكيد
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteVariant(null)}
                                className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 text-[11px] font-bold transition-colors cursor-pointer"
                                title={`إلغاء حذف مقاس ${size} من لون ${group.color}`}
                                aria-label={`إلغاء حذف مقاس ${size} من لون ${group.color}`}
                              >
                                إلغاء
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDeleteVariant({
                                  color: group.color,
                                  size,
                                })
                              }
                              className="px-2 py-1 rounded bg-red-950/60 hover:bg-red-900/90 border border-red-800/80 text-red-300 hover:text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                              title={`حذف مقاس ${size} من لون ${group.color}`}
                              aria-label={`حذف مقاس ${size} من لون ${group.color}`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>حذف</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="text-[11px] text-neutral-400 whitespace-nowrap">
                            المخزون:
                          </label>

                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            dir="ltr"
                            aria-label={`كمية مخزون مقاس ${size} للون ${group.color}`}
                            value={
                              stockInputDrafts[`${group.color}___${size}`] ??
                              String(group.sizes[size] ?? 0)
                            }
                            onChange={(e) => {
                              const inputKey = `${group.color}___${size}`;
                              const rawValue = e.target.value;

                              setStockInputDrafts((prev) => ({
                                ...prev,
                                [inputKey]: rawValue,
                              }));

                              updateSizeStock(
                                group.color,
                                size,
                                rawValue === ''
                                  ? 0
                                  : Math.max(0, Number.parseInt(rawValue, 10) || 0)
                              );
                            }}
                            onBlur={(e) => {
                              const inputKey = `${group.color}___${size}`;
                              const rawValue = e.target.value;
                              const normalizedValue = Math.max(
                                0,
                                Number.parseInt(rawValue, 10) || 0
                              );

                              // Keep an intentionally empty field visually empty; it still saves as zero.
                              if (rawValue !== '') {
                                setStockInputDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[inputKey];
                                  return next;
                                });
                              }

                              updateSizeStock(
                                group.color,
                                size,
                                normalizedValue
                              );
                            }}
                            className="w-full min-w-0 bg-neutral-950 border border-neutral-700 rounded-lg py-2 px-3 text-center text-sm font-mono font-bold text-white placeholder-neutral-600 transition-colors focus:outline-none focus:ring-2 focus:ring-white/20 focus:border-white"
                          />
                        </div>
                      </div>
                    )
                  )}
                </div>

                {/* Add available size to this color */}
                {availableSizes.some(
                  (size) =>
                    group.sizes[size] ===
                    undefined
                ) && (
                  <div className="pt-2 flex items-center gap-2 text-xs border-t border-neutral-900">
                    <span className="text-neutral-400 text-[11px]">
                      إضافة مقاس لهذا اللون:
                    </span>

                    <div className="flex flex-wrap gap-1.5">
                      {availableSizes
                        .filter(
                          (size) =>
                            group.sizes[size] ===
                            undefined
                        )
                        .map((size) => (
                          <button
                            key={size}
                            type="button"
                            onClick={() =>
                              handleAddSizeToColor(
                                group.color,
                                size
                              )
                            }
                            className="px-2 py-0.5 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white font-mono font-bold text-[11px] transition-colors cursor-pointer"
                          >
                            + {size}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Add New Color */}
          <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-3">
            <div>
              <h3 className="text-xs font-bold text-white mb-0.5">
                إضافة لون جديد لهذا الموديل
              </h3>

              <p className="text-[11px] text-neutral-400">
                حدد اسم اللون بالعربية وبالإنجليزية مع كود اللون ليتغير تلقائيًا للعملاء بحسب لغة الموقع.
              </p>
            </div>

            {/* Quick color preset chips */}
            <div className="space-y-1.5">
              <span className="text-[10px] text-neutral-400 block font-medium">
                ألوان شائعة جاهزة للاختيار السريع:
              </span>

              <div className="flex flex-wrap gap-1.5">
                {POPULAR_COLORS.map((pc) => (
                  <button
                    key={pc.name}
                    type="button"
                    onClick={() => {
                      setNewColorInputAr(pc.nameAr);
                      setNewColorInputEn(pc.nameEn);
                      setNewColorHex(pc.hex);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-[11px] text-neutral-300 hover:text-white cursor-pointer transition-colors"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-neutral-700 shrink-0"
                      style={{
                        backgroundColor: pc.hex,
                      }}
                    />

                    <span>{pc.nameAr}</span>

                    <span
                      className="text-neutral-500 text-[10px]"
                      dir="ltr"
                    >
                      ({pc.nameEn})
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Inputs row */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
              <div className="sm:col-span-5">
                <label className="block text-[11px] text-neutral-400 mb-1">
                  اسم اللون بالعربية:
                </label>

                <input
                  type="text"
                  placeholder="مثال: زيتي، أسود كربوني، كحلي..."
                  value={newColorInputAr}
                  onChange={(e) =>
                    setNewColorInputAr(e.target.value)
                  }
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-[11px] text-neutral-400 mb-1">
                  اسم اللون بالإنجليزية (English):
                </label>

                <input
                  type="text"
                  dir="ltr"
                  placeholder="e.g. Olive Green, Carbon Black..."
                  value={newColorInputEn}
                  onChange={(e) =>
                    setNewColorInputEn(e.target.value)
                  }
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-lg py-2 px-3 text-xs text-white focus:outline-none focus:border-white text-left font-sans"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col justify-end">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={newColorHex}
                    onChange={(e) =>
                      setNewColorHex(e.target.value)
                    }
                    title="اختيار درجة اللون"
                    className="w-10 h-9 rounded-lg bg-transparent border border-neutral-700 cursor-pointer p-0.5"
                  />

                  <button
                    type="button"
                    onClick={addColorGroup}
                    className="flex-1 py-2 px-3 bg-white hover:bg-neutral-200 text-black rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer h-9 shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="pt-4 flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto justify-center py-3 px-8 bg-white hover:bg-neutral-200 text-black font-extrabold text-sm rounded-xl transition-all flex items-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Check className="w-4 h-4" />

            <span>
              {isSaving
                ? 'جاري الحفظ...'
                : 'حفظ ونشر التعديلات'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};