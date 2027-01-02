import fs from 'fs';
import path from 'path';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/error.middleware';
import { getMasterAtmDir, getMasterCalcSheetsDir } from '../config/storage';

export class ProductsService {
  async getAllProducts(query?: { search?: string; laboratory?: string }) {
    const where: any = {};

    if (query?.laboratory && query.laboratory !== 'ALL') {
      where.laboratory = query.laboratory.toUpperCase();
    }

    if (query?.search) {
      const term = query.search.trim();
      where.OR = [
        { brandName: { contains: term, mode: 'insensitive' } },
        { genericName: { contains: term, mode: 'insensitive' } },
        { atmCode: { contains: term, mode: 'insensitive' } },
        { dosageForm: { contains: term, mode: 'insensitive' } },
      ];
    }

    const products = await prisma.product.findMany({
      where,
      orderBy: [
        { brandName: 'asc' },
        { createdAt: 'desc' },
      ],
      include: {
        documents: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            fileName: true,
            fileSize: true,
            mimeType: true,
            category: true,
            documentNumber: true,
            versionNumber: true,
            version: true,
            versionNotes: true,
            uploadedById: true,
            uploadedByName: true,
            isCurrent: true,
            deleteRequested: true,
            deleteRequestedAt: true,
            deleteRequestedById: true,
            deleteRequestedByName: true,
            deleteReason: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    return products.map((prod) => {
      const currentDoc = prod.documents[0] || null;
      return {
        ...prod,
        documents: prod.documents,
        currentDocument: currentDoc,
        totalDocuments: prod.documents.length,
      };
    });
  }

  async getPaginatedProducts(query: {
    page?: number;
    limit?: number;
    search?: string;
    searchBy?: string;
    laboratory?: string;
    category?: string;
    productCategory?: string;
    fileType?: string;
    recentlyUpdated?: boolean;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 25));
    const skip = (page - 1) * limit;
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const andConditions: any[] = [];

    if (query.laboratory && query.laboratory.toUpperCase() !== 'ALL') {
      andConditions.push({ laboratory: query.laboratory.toUpperCase() });
    }

    if (query.productCategory && query.productCategory.toUpperCase() !== 'ALL') {
      andConditions.push({ productCategory: query.productCategory.toUpperCase() });
    }

    const trimmedSearch = query.search ? query.search.trim() : '';
    const searchBy = (query.searchBy || 'ALL').toUpperCase();
    const strippedVersion = trimmedSearch.replace(/^v/i, '');
    const withVVersion = `v${strippedVersion}`;
    const numericVersionMatch = /^\d+(\.0)?$/.test(strippedVersion)
      ? parseInt(strippedVersion, 10)
      : null;

    const versionWhereClause = {
      OR: [
        { versionNumber: { contains: trimmedSearch, mode: 'insensitive' as const } },
        { versionNumber: { contains: withVVersion, mode: 'insensitive' as const } },
        { versionNumber: { contains: strippedVersion, mode: 'insensitive' as const } },
        ...(numericVersionMatch !== null
          ? [{ AND: [{ versionNumber: null }, { version: numericVersionMatch }] }]
          : []),
      ],
    };

    if (trimmedSearch) {
      if (searchBy === 'NAME') {
        andConditions.push({
          OR: [
            { brandName: { contains: trimmedSearch, mode: 'insensitive' } },
            { genericName: { contains: trimmedSearch, mode: 'insensitive' } },
            { atmCode: { contains: trimmedSearch, mode: 'insensitive' } },
            {
              documents: {
                some: {
                  OR: [
                    { fileName: { contains: trimmedSearch, mode: 'insensitive' } },
                  ],
                },
              },
            },
          ],
        });
      } else if (searchBy === 'DOC_NUMBER') {
        andConditions.push({
          documents: {
            some: { documentNumber: { contains: trimmedSearch, mode: 'insensitive' } },
          },
        });
      } else if (searchBy === 'VERSION') {
        andConditions.push({
          documents: {
            some: versionWhereClause,
          },
        });
      } else {
        andConditions.push({
          OR: [
            { brandName: { contains: trimmedSearch, mode: 'insensitive' } },
            { genericName: { contains: trimmedSearch, mode: 'insensitive' } },
            { atmCode: { contains: trimmedSearch, mode: 'insensitive' } },
            {
              documents: {
                some: {
                  OR: [
                    { fileName: { contains: trimmedSearch, mode: 'insensitive' } },
                    { documentNumber: { contains: trimmedSearch, mode: 'insensitive' } },
                    ...versionWhereClause.OR,
                  ],
                },
              },
            },
          ],
        });
      }
    }

    const activeCategory = query.category && query.category.toUpperCase() !== 'ALL' ? query.category.trim() : '';
    if (activeCategory) {
      andConditions.push({
        documents: {
          some: { category: { equals: activeCategory, mode: 'insensitive' } },
        },
      });
    } else if (query.fileType && query.fileType.toUpperCase() !== 'ALL') {
      const ft = query.fileType.toUpperCase();
      if (ft === 'STP') {
        andConditions.push({
          documents: {
            some: {
              OR: [
                { category: { contains: 'STP', mode: 'insensitive' } },
                { fileName: { contains: 'stp', mode: 'insensitive' } },
              ],
            },
          },
        });
      } else if (ft === 'CALC') {
        andConditions.push({
          documents: {
            some: {
              OR: [
                { category: { contains: 'CALCULATION', mode: 'insensitive' } },
                { fileName: { endsWith: '.xlsx', mode: 'insensitive' } },
                { fileName: { endsWith: '.xls', mode: 'insensitive' } },
              ],
            },
          },
        });
      } else if (ft === 'COA') {
        andConditions.push({
          documents: {
            some: {
              OR: [
                { category: { contains: 'COA', mode: 'insensitive' } },
                { fileName: { contains: 'coa', mode: 'insensitive' } },
              ],
            },
          },
        });
      }
    }

    if (query.recentlyUpdated) {
      andConditions.push({
        documents: {
          some: {
            OR: [
              { updatedAt: { gte: sevenDaysAgo } },
              { createdAt: { gte: sevenDaysAgo } },
            ],
          },
        },
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    const [
      products,
      total,
      totalProducts,
      totalAttachedFiles,
      pendingDeletions,
      recentlyUpdatedCount,
      labGroups,
    ] = await Promise.all([
      prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          _count: {
            select: { documents: true, samples: true },
          },
          samples: {
            orderBy: { createdAt: 'desc' },
            take: 3,
            select: {
              id: true,
              sampleCode: true,
              createdAt: true,
            },
          },
          documents: {
            orderBy: { createdAt: 'desc' },
            take: trimmedSearch || activeCategory ? 50 : 5,
            select: {
              id: true,
              title: true,
              fileName: true,
              fileSize: true,
              mimeType: true,
              category: true,
              documentNumber: true,
              versionNumber: true,
              version: true,
              versionNotes: true,
              uploadedById: true,
              uploadedByName: true,
              isCurrent: true,
              deleteRequested: true,
              deleteRequestedAt: true,
              deleteRequestedById: true,
              deleteRequestedByName: true,
              deleteReason: true,
              deleteStatus: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      }),
      prisma.product.count({ where }),
      prisma.product.count(),
      prisma.productDocument.count(),
      prisma.productDocument.count({
        where: {
          OR: [{ deleteRequested: true }, { deleteStatus: 'PENDING' }],
        },
      }),
      prisma.productDocument.count({
        where: {
          OR: [
            { updatedAt: { gte: sevenDaysAgo } },
            { createdAt: { gte: sevenDaysAgo } },
          ],
        },
      }),
      prisma.product.groupBy({
        by: ['laboratory'],
        _count: { _all: true },
      }),
    ]);

    const labCounts = {
      ALL: totalProducts,
      GENERAL: 0,
      PENICILLIN: 0,
      CEPHALOSPORIN: 0,
    };
    for (const g of labGroups) {
      const key = (g.laboratory || 'GENERAL').toUpperCase();
      if (key === 'GENERAL') labCounts.GENERAL += g._count._all;
      else if (key === 'PENICILLIN') labCounts.PENICILLIN += g._count._all;
      else if (key === 'CEPHALOSPORIN') labCounts.CEPHALOSPORIN += g._count._all;
    }

    const totalPages = Math.max(1, Math.ceil(total / limit));

    const isDocMatch = (doc: any) => {
      let matchedBySearch = false;
      if (trimmedSearch) {
        const docNum = (doc.documentNumber || '').trim().toLowerCase();
        const verNum = (doc.versionNumber || `v${doc.version || 1}.0`).trim().toLowerCase();
        const fName = (doc.fileName || '').trim().toLowerCase();
        const termLower = trimmedSearch.toLowerCase();
        const matchesDocNum = docNum.includes(termLower);
        const matchesName = fName.includes(termLower);
        const matchesVer =
          verNum.includes(termLower) ||
          verNum.includes(withVVersion.toLowerCase()) ||
          verNum.includes(strippedVersion.toLowerCase());
        if (searchBy === 'NAME') matchedBySearch = matchesName;
        else if (searchBy === 'DOC_NUMBER') matchedBySearch = matchesDocNum;
        else if (searchBy === 'VERSION') matchedBySearch = matchesVer;
        else if (searchBy === 'ALL') matchedBySearch = matchesName || matchesDocNum || matchesVer;
      }
      const matchedByCategory = activeCategory
        ? (doc.category || '').trim().toLowerCase() === activeCategory.toLowerCase()
        : false;
      return matchedBySearch || matchedByCategory;
    };

    return {
      data: products.map((prod) => {
        const sortedDocs =
          trimmedSearch || activeCategory
            ? [...prod.documents].sort((a, b) => Number(isDocMatch(b)) - Number(isDocMatch(a)))
            : prod.documents;
        return {
          ...prod,
          documents: sortedDocs,
          currentDocument: sortedDocs[0] || null,
          totalDocuments: prod._count.documents,
        };
      }),
      total,
      page,
      limit,
      totalPages,
      counts: {
        totalProducts,
        totalAttachedFiles,
        pendingDeletions,
        recentlyUpdated: recentlyUpdatedCount,
        labs: labCounts,
      },
    };
  }

  async searchProducts(q: string, laboratory?: string, limit: number = 25) {
    const safeLimit = Math.min(50, Math.max(1, limit));
    const where: any = {};
    if (laboratory && laboratory.toUpperCase() !== 'ALL') {
      where.laboratory = laboratory.toUpperCase();
    }
    if (q) {
      where.OR = [
        { brandName: { contains: q, mode: 'insensitive' } },
        { genericName: { contains: q, mode: 'insensitive' } },
        { atmCode: { contains: q, mode: 'insensitive' } },
      ];
    }

    return prisma.product.findMany({
      where,
      take: safeLimit,
      orderBy: { brandName: 'asc' },
      select: {
        id: true,
        brandName: true,
        genericName: true,
        atmCode: true,
        laboratory: true,
      },
    });
  }

  async getProductById(id: string) {
    let product = await prisma.product.findUnique({
      where: { id },
      include: {
        documents: {
          orderBy: { createdAt: 'desc' },
          include: {
            uploadedBy: {
              select: {
                id: true,
                fullName: true,
                employeeId: true,
                role: true,
                department: true,
              },
            },
          },
        },
      },
    });

    if (!product) {
      product = await prisma.product.findFirst({
        where: {
          OR: [
            { atmCode: { equals: id, mode: 'insensitive' } },
            { brandName: { equals: id, mode: 'insensitive' } },
            { genericName: { equals: id, mode: 'insensitive' } },
          ],
        },
        include: {
          documents: {
            orderBy: { createdAt: 'desc' },
            include: {
              uploadedBy: {
                select: {
                  id: true,
                  fullName: true,
                  employeeId: true,
                  role: true,
                  department: true,
                },
              },
            },
          },
        },
      });
    }

    if (!product) {
      throw new AppError('Product not found', 404);
    }

    const currentDocument = product.documents.find((d) => d.isCurrent) || product.documents[0] || null;

    return {
      ...product,
      currentDocument,
    };
  }

  async createProduct(
    data: {
      brandName: string;
      genericName?: string;
      dosageForm?: string;
      strength?: string;
      packSize?: string;
      laboratory?: string;
      labName?: string;
      atmCode?: string;
      version?: string;
      status?: string;
      specs?: string;
      description?: string;
      parameters?: string[];
    },
    user?: any
  ) {
    if (!data.brandName?.trim()) {
      throw new AppError('Product Brand Name is required', 400);
    }

    const cleanName = data.brandName.trim();
    const baseSlug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'product';
    let id = baseSlug;
    const existing = await prisma.product.findUnique({ where: { id } });
    if (existing) {
      id = `${baseSlug}-${Date.now().toString(36)}`;
    }

    const lab = (data.laboratory || 'GENERAL').toUpperCase();
    const labName =
      data.labName?.trim() ||
      (lab === 'CEPHALOSPORIN'
        ? 'Cephalosporin Lab (SAF)'
        : lab === 'PENICILLIN'
        ? 'Penicillin Lab (PEN)'
        : 'Chemical Lab General (CLG)');
    const atmCode =
      data.atmCode?.trim() || `QC/${lab.slice(0, 3)}/ATM-${Math.floor(100 + Math.random() * 900)}`;

    const product = await prisma.product.create({
      data: {
        id,
        brandName: cleanName,
        genericName: data.genericName?.trim() || cleanName,
        dosageForm: data.dosageForm?.trim() || 'Solid / Liquid Formulation',
        strength: data.strength?.trim() || 'Standard Strength',
        packSize: data.packSize?.trim() || 'Commercial Pack',
        laboratory: lab,
        labName,
        atmCode,
        version: data.version?.trim() || 'Version: 01 (USP 2026)',
        status: data.status || 'COMPENDIAL_READY',
        specs: data.specs?.trim() || 'USP 2026 / BP 2025 Approved Monograph',
        description:
          data.description?.trim() || `Approved pharmaceutical specification protocol for ${cleanName}.`,
        parameters:
          Array.isArray(data.parameters) && data.parameters.length > 0
            ? data.parameters
            : ['Physical Description', 'Assay % (90.0% - 110.0%)', 'Related Substances'],
      },
      include: {
        documents: true,
      },
    });

    try {
      await prisma.auditTrail.create({
        data: {
          entityName: 'Product',
          entityId: product.id,
          action: 'PRODUCT_REGISTERED',
          performedById: user?.id || null,
          performedByName: user?.fullName || 'Documentation Manager',
          role: String(user?.role || 'DOCUMENTATION_MANAGER'),
          reasonForChange: `Registered new commercial product ${product.brandName} (${product.atmCode})`,
          diffPayload: JSON.stringify({
            id: product.id,
            brandName: product.brandName,
            genericName: product.genericName,
            atmCode: product.atmCode,
            laboratory: product.laboratory,
          }),
        },
      });
    } catch (e) {}

    return product;
  }

  async uploadDocument(data: {
    productId: string;
    masterCatalogProductId?: string;
    productCategory?: string;
    title?: string;
    versionNotes?: string;
    laboratory?: string;
    labName?: string;
    docType?: string;
    category?: string;
    documentNumber?: string;
    versionNumber?: string;
    sheetOrder?: number;
    testTitle?: string;
    isActive?: boolean;
    file: Express.Multer.File;
    user: any;
    bypassAtmApprovalCheck?: boolean;
  }) {
    if (!data.file) {
      throw new AppError('Document file is required', 400);
    }

    const actorRole = String(data.user?.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (actorRole !== 'SUPER_ADMIN' && actorRole !== 'DOCUMENTATION_MANAGER') {
      throw new AppError(
        'Access denied: Only Documentation Manager (Asim) and Super Admin (Zohaib Zeeshan) are authorized to upload documents.',
        403
      );
    }

    const targetLab = data.laboratory?.trim().toUpperCase() || 'GENERAL';
    const targetLabName =
      data.labName?.trim() ||
      (targetLab === 'GENERAL'
        ? 'General Quality Control Lab'
        : targetLab === 'PENICILLIN'
        ? 'Penicillin QC Lab'
        : targetLab === 'CEPHALOSPORIN'
        ? 'Cephalosporin Lab'
        : targetLab === 'MICROBIOLOGY'
        ? 'Microbiology Lab'
        : targetLab === 'SAF'
        ? 'Semi-Automated Formulation Lab'
        : `${targetLab.charAt(0) + targetLab.slice(1).toLowerCase()} Lab`);

    // 1. Resolve product brand name if an existing ID or masterCatalogProductId was passed
    let existingById: any = null;
    if (data.productId) {
      existingById = await prisma.product.findUnique({
        where: { id: data.productId },
        include: { documents: true },
      });
    }

    let masterCatalogItem: any = null;
    if (data.masterCatalogProductId) {
      masterCatalogItem = await prisma.masterCatalogProduct.findUnique({
        where: { id: data.masterCatalogProductId },
      });
    }

    const targetBrandName = (
      masterCatalogItem?.name ||
      (existingById ? existingById.brandName : data.productId)
    ).trim();

    if (!masterCatalogItem && targetBrandName) {
      masterCatalogItem = await prisma.masterCatalogProduct.findFirst({
        where: { name: { equals: targetBrandName, mode: 'insensitive' }, isActive: true },
      });
    }

    // 2. Find product specifically in the TARGET laboratory
    let product: any = null;
    if (existingById && existingById.laboratory === targetLab) {
      product = existingById;
    } else if (masterCatalogItem?.id) {
      product = await prisma.product.findFirst({
        where: {
          masterCatalogProductId: masterCatalogItem.id,
          laboratory: targetLab,
        },
        include: { documents: true },
      });
    }
    if (!product) {
      product = await prisma.product.findFirst({
        where: {
          brandName: { equals: targetBrandName, mode: 'insensitive' },
          laboratory: targetLab,
        },
        include: { documents: true },
      });
    }

    const requestedProductCategory = data.productCategory
      ? String(data.productCategory).trim().toUpperCase()
      : null;
    const effectiveProductCategory =
      requestedProductCategory === 'CUSTOM'
        ? 'CUSTOM'
        : masterCatalogItem?.category || requestedProductCategory || null;

    if (product && ((masterCatalogItem?.id && !product.masterCatalogProductId) || (effectiveProductCategory && !product.productCategory))) {
      product = await prisma.product.update({
        where: { id: product.id },
        data: {
          ...(masterCatalogItem?.id && !product.masterCatalogProductId ? { masterCatalogProductId: masterCatalogItem.id } : {}),
          ...(effectiveProductCategory && !product.productCategory ? { productCategory: effectiveProductCategory } : {}),
        },
        include: { documents: true },
      });
    }

    // 3. If product does NOT exist in targetLab, create an independent record for this lab!
    // (Never modify or move a product from another laboratory)
    if (!product) {
      const baseSlug = targetBrandName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'product';
      const newId = `${baseSlug}-${targetLab.toLowerCase()}-${Date.now().toString(36)}`;
      const labCode = targetLab === 'PENICILLIN' ? 'PEN' : targetLab === 'CEPHALOSPORIN' ? 'CEP' : 'CLG';
      const atmCode = `QC/${labCode}/ATM-${Math.floor(100 + Math.random() * 900)}`;

      product = await prisma.product.create({
        data: {
          id: newId,
          brandName: targetBrandName,
          masterCatalogProductId: requestedProductCategory === 'CUSTOM' ? null : (masterCatalogItem?.id || null),
          productCategory: effectiveProductCategory,
          genericName: existingById ? existingById.genericName : targetBrandName,
          dosageForm: existingById ? existingById.dosageForm : 'Pharmaceutical Document / Spec',
          strength: existingById ? existingById.strength : 'Standard',
          packSize: existingById ? existingById.packSize : 'Commercial',
          laboratory: targetLab,
          labName: targetLabName,
          atmCode,
          version: existingById ? existingById.version : 'Version: 01',
          status: 'COMPENDIAL_READY',
          specs: 'Approved Specification Document',
          description: `Document record entry for ${targetBrandName} in ${targetLabName}.`,
          parameters: existingById && existingById.parameters?.length > 0
            ? existingById.parameters
            : ['Document Review', 'Monograph Verification'],
        },
        include: { documents: true },
      });
    }

    // Document category (supports standard keys and custom user-entered category names)
    const docCategory = (data.docType || data.category || 'GENERAL_DOC').trim();
    const upperDocType = docCategory.toUpperCase();
    const normalizedDocType: 'ATM' | 'CALC_SHEET' | null =
      upperDocType === 'CALC_SHEET' || upperDocType.includes('CALC')
        ? 'CALC_SHEET'
        : upperDocType === 'ATM' || upperDocType.includes('ATM') || upperDocType.includes('STP')
        ? 'ATM'
        : null;

    // Enforce 2-step ATM Edit Approval when replacing an existing active ATM
    let approvedAtmEditReqId: string | null = null;
    if (normalizedDocType === 'ATM' && !data.bypassAtmApprovalCheck) {
      const existingAtm = (product.documents || []).find(
        (d: any) =>
          d.isCurrent &&
          d.isActive !== false &&
          (String(d.docType || '').toUpperCase() === 'ATM' ||
            String(d.category || '').toUpperCase().includes('ATM'))
      );
      if (existingAtm) {
        const uploaderRole = String(data.user?.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
        if (uploaderRole !== 'SUPER_ADMIN' && uploaderRole !== 'ADMIN') {
          if (uploaderRole === 'DOCUMENTATION_MANAGER') {
            const approvedReq = await prisma.atmEditRequest.findFirst({
              where: {
                documentId: existingAtm.id,
                requestedBy: data.user?.id,
                status: 'APPROVED',
              },
              orderBy: { reviewedAt: 'desc' },
            });
            if (!approvedReq) {
              throw new AppError(
                'ATM files are strictly read-only. You must request and receive Super Admin approval before replacing this ATM.',
                403
              );
            }
            approvedAtmEditReqId = approvedReq.id;
          } else {
            throw new AppError('Access denied: ATM files are strictly read-only for your role.', 403);
          }
        }
      }
    }

    // Move uploaded file to structured LIMS_STORAGE_ROOT master template directory when ATM or CALC_SHEET
    let storedFilePath = data.file.path;
    if (normalizedDocType === 'ATM' || normalizedDocType === 'CALC_SHEET') {
      const targetDir =
        normalizedDocType === 'CALC_SHEET'
          ? getMasterCalcSheetsDir(product.laboratory, product.brandName || product.atmCode || product.id)
          : getMasterAtmDir(product.laboratory, product.brandName || product.atmCode || product.id);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      const ext = path.extname(data.file.originalname).toLowerCase() || '.bin';
      const safeBase =
        path
          .basename(data.file.originalname, path.extname(data.file.originalname))
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 80) || 'document';
      const targetPath = path.join(targetDir, `${Date.now()}-${safeBase}${ext}`);
      try {
        fs.renameSync(data.file.path, targetPath);
      } catch {
        fs.copyFileSync(data.file.path, targetPath);
        try {
          fs.unlinkSync(data.file.path);
        } catch {}
      }
      storedFilePath = targetPath;
    }

    // Determine document version for this specific file
    const matchingDocs = product.documents.filter(
      (d: any) => d.fileName.toLowerCase() === data.file.originalname.toLowerCase()
    );
    const maxVersion = matchingDocs.length > 0
      ? Math.max(...matchingDocs.map((d: any) => d.version))
      : 0;
    const nextVersion = maxVersion + 1;
    const incomingDocNumber = data.documentNumber?.trim() || null;
    const incomingVersionNumber = data.versionNumber?.trim() || `v${nextVersion}.0`;

    // GMP validation: prevent duplicate Document Number + Version Number on the same product
    if (incomingDocNumber) {
      const hasDuplicateDocVersion = product.documents.some(
        (d: any) =>
          (d.documentNumber || '').trim().toLowerCase() === incomingDocNumber.toLowerCase() &&
          (d.versionNumber || `v${d.version || 1}.0`).trim().toLowerCase() === incomingVersionNumber.toLowerCase()
      );
      if (hasDuplicateDocVersion) {
        throw new AppError('This Document Number and Version already exists for this product.', 409);
      }
    }

    // Only supersede previous revision if the exact same file name was uploaded again
    if (matchingDocs.length > 0) {
      await prisma.productDocument.updateMany({
        where: {
          productId: product.id,
          fileName: { equals: data.file.originalname, mode: 'insensitive' },
          isCurrent: true,
        },
        data: { isCurrent: false },
      });
    }

    const mimeType = data.file.mimetype || 'application/octet-stream';

    const defaultTitle = data.title?.trim() || `${data.file.originalname.replace(/\.[^/.]+$/, '')}`;
    const defaultNotes = nextVersion === 1
      ? `Uploaded ${data.file.originalname}`
      : (data.versionNotes?.trim() || `Superseded previous revision with version ${nextVersion}`);

    const existingCalcCount =
      normalizedDocType === 'CALC_SHEET'
        ? product.documents.filter((d: any) => d.docType === 'CALC_SHEET' && d.isCurrent).length
        : 0;

    // Create new current document record
    const newDocument = await prisma.productDocument.create({
      data: {
        productId: product.id,
        productName: product.brandName,
        productCode: product.atmCode,
        category: docCategory,
        docType: normalizedDocType,
        sheetOrder:
          data.sheetOrder !== undefined
            ? data.sheetOrder
            : normalizedDocType === 'CALC_SHEET'
            ? existingCalcCount + 1
            : null,
        testTitle: data.testTitle?.trim() || defaultTitle,
        isActive: data.isActive !== undefined ? data.isActive : true,
        title: data.title?.trim() || defaultTitle,
        documentNumber: data.documentNumber?.trim() || null,
        versionNumber: data.versionNumber?.trim() || `v${nextVersion}.0`,
        fileName: data.file.originalname,
        fileSize: data.file.size,
        mimeType,
        filePath: storedFilePath,
        version: nextVersion,
        versionNotes: defaultNotes,
        uploadedById: data.user?.id || null,
        uploadedByName: data.user?.fullName || 'Documentation Manager',
        isCurrent: true,
      },
    });

    // 21 CFR Part 11 ALCOA+ Audit Trail
    try {
      await prisma.auditTrail.create({
        data: {
          entityName: 'ProductDocument',
          entityId: newDocument.id,
          action: nextVersion === 1 ? 'PRODUCT_DOCUMENT_UPLOADED' : 'PRODUCT_DOCUMENT_VERSION_UPDATED',
          performedById: data.user?.id || null,
          performedByName: data.user?.fullName || 'Documentation Manager',
          role: String(data.user?.role || 'DOCUMENTATION_MANAGER'),
          reasonForChange: `Uploaded ${nextVersion === 1 ? 'initial' : 'version ' + nextVersion} product description PDF document for ${product.brandName} (${product.atmCode}): ${data.file.originalname} (${(data.file.size / 1024).toFixed(1)} KB)`,
          diffPayload: JSON.stringify({
            productId: product.id,
            productName: product.brandName,
            productCode: product.atmCode,
            version: nextVersion,
            fileName: data.file.originalname,
            fileSize: data.file.size,
            versionNotes: defaultNotes,
          }),
        },
      });
    } catch (auditErr) {
      console.warn('Could not write audit trail for document upload:', auditErr);
    }

    if (approvedAtmEditReqId) {
      await prisma.atmEditRequest.update({
        where: { id: approvedAtmEditReqId },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
        },
      });
    }

    return newDocument;
  }

  async getDocumentHistory(productId: string) {
    const documents = await prisma.productDocument.findMany({
      where: { productId },
      orderBy: { version: 'desc' },
      include: {
        uploadedBy: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            role: true,
            department: true,
          },
        },
      },
    });

    return documents;
  }

  async getPaginatedDocumentHistory(productId: string, page: number = 1, limit: number = 50) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const skip = (safePage - 1) * safeLimit;

    const [documents, total] = await Promise.all([
      prisma.productDocument.findMany({
        where: { productId },
        skip,
        take: safeLimit,
        orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
        include: {
          uploadedBy: {
            select: {
              id: true,
              fullName: true,
              employeeId: true,
              role: true,
              department: true,
            },
          },
        },
      }),
      prisma.productDocument.count({ where: { productId } }),
    ]);

    return {
      data: documents,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    };
  }

  async getCurrentDocumentByProductId(productId: string) {
    const doc = await prisma.productDocument.findFirst({
      where: { productId, isCurrent: true },
      orderBy: { version: 'desc' },
      include: {
        uploadedBy: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            role: true,
          },
        },
      },
    });

    if (!doc) {
      return prisma.productDocument.findFirst({
        where: { productId },
        orderBy: { version: 'desc' },
      });
    }

    return doc;
  }

  async getDocumentById(id: string) {
    const doc = await prisma.productDocument.findUnique({
      where: { id },
      include: {
        product: true,
        uploadedBy: {
          select: {
            id: true,
            fullName: true,
            employeeId: true,
            role: true,
            department: true,
          },
        },
      },
    });

    if (!doc) {
      throw new AppError('Document not found', 404);
    }

    return doc;
  }

  async getDocumentFileDetails(id: string) {
    const doc = await prisma.productDocument.findUnique({
      where: { id },
    });

    if (!doc) {
      throw new AppError('Document not found', 404);
    }

    if (!fs.existsSync(doc.filePath)) {
      throw new AppError('Document file does not exist on disk storage', 404);
    }

    return {
      filePath: doc.filePath,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
      doc,
    };
  }

  async getPendingDeletionRequests() {
    return prisma.productDocument.findMany({
      where: {
        OR: [
          { deleteRequested: true },
          { deleteStatus: 'PENDING' },
        ],
      },
      include: {
        product: {
          select: {
            id: true,
            brandName: true,
            genericName: true,
            atmCode: true,
            laboratory: true,
          },
        },
      },
      orderBy: {
        deleteRequestedAt: 'desc',
      },
    });
  }

  async getDeletionUpdates() {
    return prisma.productDocument.findMany({
      where: {
        deleteStatus: {
          in: ['PENDING', 'APPROVED', 'REJECTED'],
        },
      },
      include: {
        product: {
          select: {
            id: true,
            brandName: true,
            genericName: true,
            atmCode: true,
            laboratory: true,
          },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });
  }

  async deleteDocument(id: string, user: any, reason?: string) {
    const doc = await prisma.productDocument.findUnique({
      where: { id },
    });

    if (!doc) {
      throw new AppError('Document not found', 404);
    }

    if (user?.id && doc.deleteRequestedById && doc.deleteRequestedById === user.id) {
      throw new AppError('Forbidden: You cannot approve your own deletion request', 403);
    }

    const userRole = String(user?.role || '').toUpperCase();
    const isAdmin = userRole === 'ADMIN' || userRole === 'SUPER_ADMIN' || userRole === 'HOD';

    // If non-admin (e.g. DOCUMENTATION_MANAGER):
    if (!isAdmin) {
      // 1. If already APPROVED by Administrator: allow the Documentation user to execute deletion of this approved document!
      if (doc.deleteStatus === 'APPROVED') {
        if (doc.isCurrent) {
          const remainingDocs = await prisma.productDocument.findMany({
            where: { productId: doc.productId, id: { not: id } },
            orderBy: { version: 'desc' },
          });
          if (remainingDocs.length > 0) {
            await prisma.productDocument.update({
              where: { id: remainingDocs[0].id },
              data: { isCurrent: true },
            });
          }
        }

        if (fs.existsSync(doc.filePath)) {
          try {
            fs.unlinkSync(doc.filePath);
          } catch (err) {
            console.warn('Could not remove file from disk:', err);
          }
        }

        await prisma.productDocument.delete({
          where: { id },
        });

        try {
          await prisma.auditTrail.create({
            data: {
              entityName: 'ProductDocument',
              entityId: id,
              action: 'PRODUCT_DOCUMENT_DELETED',
              performedById: user?.id || null,
              performedByName: user?.fullName || user?.username || 'Documentation User',
              role: userRole,
              reasonForChange: `Documentation Manager executed authorized permanent deletion of document "${doc.fileName}" (v${doc.version}.0) following Administrator approval by ${doc.deleteApprovedByName || 'Administrator'}.`,
              diffPayload: JSON.stringify({
                deletedDocId: id,
                productId: doc.productId,
                version: doc.version,
                fileName: doc.fileName,
                status: 'DELETED',
                approvedBy: doc.deleteApprovedByName,
                approvedAt: doc.deleteApprovedAt,
                executedBy: user?.fullName || user?.username,
                executedAt: new Date().toISOString(),
              }),
            },
          });
        } catch (auditErr) {}

        return {
          success: true,
          deleted: true,
          message: `Approved document "${doc.fileName}" has been permanently deleted from the system.`,
        };
      }

      // 2. If deletion request is currently PENDING approval: prevent deletion!
      if (doc.deleteStatus === 'PENDING' || doc.deleteRequested) {
        throw new AppError(
          `Cannot delete document "${doc.fileName}". Deletion request is currently pending Administrator approval.`,
          403
        );
      }

      // 3. If deletion request was REJECTED: prevent deletion!
      if (doc.deleteStatus === 'REJECTED') {
        throw new AppError(
          `Cannot delete document "${doc.fileName}". Deletion request was rejected by Administrator: "${doc.deleteRejectionReason || 'Document retained by Administrator.'}".`,
          403
        );
      }

      // 4. Initial request from Documentation user: submit request to Admin (Status: PENDING)
      const updated = await prisma.productDocument.update({
        where: { id },
        data: {
          deleteRequested: true,
          deleteStatus: 'PENDING',
          deleteRequestedAt: new Date(),
          deleteRequestedById: user?.id || null,
          deleteRequestedByName: user?.fullName || user?.username || 'Documentation Manager',
          deleteReason: reason || 'Document deletion requested by Documentation Manager',
          deleteApprovedById: null,
          deleteApprovedByName: null,
          deleteApprovedAt: null,
          deleteRejectionReason: null,
        },
      });

      try {
        await prisma.auditTrail.create({
          data: {
            entityName: 'ProductDocument',
            entityId: id,
            action: 'PRODUCT_DOCUMENT_DELETE_REQUESTED',
            performedById: user?.id || null,
            performedByName: user?.fullName || user?.username || 'Documentation Manager',
            role: userRole,
            reasonForChange: `Documentation Manager requested deletion of document "${doc.fileName}" (v${doc.version}.0) for product "${doc.productName}". Status: PENDING. Sent to Administrator for sign-off.`,
            diffPayload: JSON.stringify({
              docId: id,
              fileName: doc.fileName,
              status: 'PENDING',
              deleteReason: reason || 'Document deletion requested by Documentation Manager',
              requestedAt: new Date().toISOString(),
            }),
          },
        });
      } catch (auditErr) {
        console.warn('Audit trail failed:', auditErr);
      }

      return {
        success: true,
        pendingApproval: true,
        message: `Deletion request for "${doc.fileName}" submitted to Administrator for review. Status: Pending.`,
        document: updated,
      };
    }

    // Direct Admin / Super Admin Deletion
    if (doc.isCurrent) {
      const remainingDocs = await prisma.productDocument.findMany({
        where: { productId: doc.productId, id: { not: id } },
        orderBy: { version: 'desc' },
      });
      if (remainingDocs.length > 0) {
        await prisma.productDocument.update({
          where: { id: remainingDocs[0].id },
          data: { isCurrent: true },
        });
      }
    }

    if (fs.existsSync(doc.filePath)) {
      try {
        fs.unlinkSync(doc.filePath);
      } catch (err) {
        console.warn('Could not remove file from disk:', err);
      }
    }

    await prisma.productDocument.delete({
      where: { id },
    });

    try {
      await prisma.auditTrail.create({
        data: {
          entityName: 'ProductDocument',
          entityId: id,
          action: 'PRODUCT_DOCUMENT_DELETED',
          performedById: user?.id || null,
          performedByName: user?.fullName || 'Administrator',
          role: userRole,
          reasonForChange: `Directly deleted version ${doc.version} of product description document for product ${doc.productName} (${doc.productCode})`,
          diffPayload: JSON.stringify({
            deletedDocId: id,
            productId: doc.productId,
            version: doc.version,
            fileName: doc.fileName,
            status: 'DELETED',
          }),
        },
      });
    } catch (auditErr) {}

    return { success: true, message: 'Document removed successfully' };
  }

  async approveDeletion(id: string, user: any) {
    const doc = await prisma.productDocument.findUnique({
      where: { id },
    });

    if (!doc) {
      throw new AppError('Document not found', 404);
    }

    if (user?.id && doc.deleteRequestedById && doc.deleteRequestedById === user.id) {
      throw new AppError('Forbidden: You cannot approve your own deletion request', 403);
    }

    const userRoleStr = String(user?.role || 'ADMIN');
    const isUserHOD =
      userRoleStr === 'HOD' ||
      (user?.role === 'ADMIN' &&
        (user?.username === 'admin.office' ||
          user?.employeeId?.includes('HOD') ||
          user?.fullName?.toUpperCase().includes('HOD')));
    const approverRoleLabel = isUserHOD ? 'HOD' : userRoleStr === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin';
    const approverName = user?.fullName || (isUserHOD ? 'Head of Department (HOD)' : user?.username || 'Administrator');

    const updated = await prisma.productDocument.update({
      where: { id },
      data: {
        deleteRequested: false,
        deleteStatus: 'APPROVED',
        deleteApprovedById: user?.id || null,
        deleteApprovedByName: `${approverName} (${approverRoleLabel})`,
        deleteApprovedAt: new Date(),
        deleteRejectionReason: null,
      },
    });

    try {
      await prisma.auditTrail.create({
        data: {
          entityName: 'ProductDocument',
          entityId: id,
          action: 'PRODUCT_DOCUMENT_DELETION_APPROVED',
          performedById: user?.id || null,
          performedByName: approverName,
          role: isUserHOD ? 'HOD' : userRoleStr,
          reasonForChange: `${approverRoleLabel} (${approverName}) approved deletion request for document "${doc.fileName}" (requested by ${doc.deleteRequestedByName || 'Documentation Manager'}). Documentation user is authorized to delete only this document.`,
          diffPayload: JSON.stringify({
            docId: id,
            productId: doc.productId,
            version: doc.version,
            fileName: doc.fileName,
            status: 'APPROVED',
            requestedBy: doc.deleteRequestedByName,
            requestedAt: doc.deleteRequestedAt,
            approvedBy: approverName,
            approvedByRole: approverRoleLabel,
            approvedAt: new Date().toISOString(),
          }),
        },
      });
    } catch (auditErr) {}

    return {
      success: true,
      message: `Deletion request for "${doc.fileName}" APPROVED by ${approverRoleLabel} (${approverName}). Documentation user has been notified and authorized to delete this document.`,
      document: updated,
    };
  }

  async rejectDeletion(id: string, user: any, reason?: string) {
    const doc = await prisma.productDocument.findUnique({
      where: { id },
    });

    if (!doc) {
      throw new AppError('Document not found', 404);
    }

    if (user?.id && doc.deleteRequestedById && doc.deleteRequestedById === user.id) {
      throw new AppError('Forbidden: You cannot approve your own deletion request', 403);
    }

    const userRoleStr = String(user?.role || 'ADMIN');
    const isUserHOD =
      userRoleStr === 'HOD' ||
      (user?.role === 'ADMIN' &&
        (user?.username === 'admin.office' ||
          user?.employeeId?.includes('HOD') ||
          user?.fullName?.toUpperCase().includes('HOD')));
    const approverRoleLabel = isUserHOD ? 'HOD' : userRoleStr === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin';
    const approverName = user?.fullName || (isUserHOD ? 'Head of Department (HOD)' : user?.username || 'Administrator');

    const rejectionReasonText =
      reason || `Document retained by ${approverRoleLabel} - required for laboratory reference.`;

    const updated = await prisma.productDocument.update({
      where: { id },
      data: {
        deleteRequested: false,
        deleteStatus: 'REJECTED',
        deleteRejectionReason: rejectionReasonText,
      },
    });

    try {
      await prisma.auditTrail.create({
        data: {
          entityName: 'ProductDocument',
          entityId: id,
          action: 'PRODUCT_DOCUMENT_DELETION_REJECTED',
          performedById: user?.id || null,
          performedByName: approverName,
          role: isUserHOD ? 'HOD' : userRoleStr,
          reasonForChange: `${approverRoleLabel} (${approverName}) rejected deletion request for document "${doc.fileName}". File retained and deletion prevented. Reason: ${rejectionReasonText}`,
          diffPayload: JSON.stringify({
            docId: id,
            fileName: doc.fileName,
            status: 'REJECTED',
            requestedBy: doc.deleteRequestedByName,
            rejectedBy: approverName,
            rejectedByRole: approverRoleLabel,
            rejectReason: rejectionReasonText,
            rejectedAt: new Date().toISOString(),
          }),
        },
      });
    } catch (auditErr) {}

    return {
      success: true,
      message: `Deletion request for "${doc.fileName}" REJECTED by ${approverRoleLabel} (${approverName}). Document retained and deletion prevented.`,
      document: updated,
    };
  }

  async withdrawDeletion(id: string, user: any) {
    const doc = await prisma.productDocument.findUnique({
      where: { id },
    });

    if (!doc) {
      throw new AppError('Document not found', 404);
    }

    if (!doc.deleteRequested && doc.deleteStatus !== 'PENDING') {
      throw new AppError('Only pending deletion requests can be withdrawn.', 400);
    }

    const userRole = (user?.role || '').toUpperCase();
    const isAdminOrApprover = ['SUPER_ADMIN', 'ADMIN', 'HOD'].includes(userRole);
    if (
      doc.deleteRequestedById &&
      user?.id &&
      doc.deleteRequestedById !== user.id &&
      !isAdminOrApprover
    ) {
      throw new AppError('You can only withdraw your own pending deletion request.', 403);
    }

    const updated = await prisma.productDocument.update({
      where: { id },
      data: {
        deleteRequested: false,
        deleteStatus: null,
        deleteReason: null,
        deleteRequestedById: null,
        deleteRequestedByName: null,
        deleteRequestedAt: null,
        deleteApprovedById: null,
        deleteApprovedByName: null,
        deleteApprovedAt: null,
        deleteRejectionReason: null,
      },
    });

    try {
      await prisma.auditTrail.create({
        data: {
          entityName: 'ProductDocument',
          entityId: id,
          action: 'PRODUCT_DOCUMENT_DELETION_WITHDRAWN',
          performedById: user?.id || null,
          performedByName: user?.fullName || user?.username || 'Documentation Manager',
          role: userRole || 'DOCUMENTATION_MANAGER',
          reasonForChange: `Pending deletion request for "${doc.fileName}" (v${doc.version}.0) was withdrawn by ${user?.fullName || user?.username || 'requester'}. Document remains active.`,
          diffPayload: JSON.stringify({
            docId: id,
            fileName: doc.fileName,
            previousStatus: 'PENDING',
            newStatus: 'WITHDRAWN',
          }),
        },
      });
    } catch (auditErr) {}

    return {
      success: true,
      message: `Deletion request for "${doc.fileName}" has been withdrawn.`,
      document: updated,
    };
  }

  async deleteProduct(id: string, user: any) {
    const product = await prisma.product.findUnique({
      where: { id },
      include: { documents: true },
    });

    if (!product) {
      throw new AppError('Product not found', 404);
    }

    for (const doc of product.documents) {
      if (fs.existsSync(doc.filePath)) {
        try {
          fs.unlinkSync(doc.filePath);
        } catch (e) {}
      }
    }

    await prisma.productDocument.deleteMany({
      where: { productId: id },
    });

    await prisma.product.delete({
      where: { id },
    });

    try {
      await prisma.auditTrail.create({
        data: {
          entityName: 'Product',
          entityId: id,
          action: 'PRODUCT_DELETED',
          performedById: user?.id || null,
          performedByName: user?.fullName || 'User',
          role: String(user?.role || 'ADMIN'),
          reasonForChange: `Deleted product ${product.brandName} (${product.atmCode})`,
          diffPayload: JSON.stringify({ deletedProductId: id, brandName: product.brandName }),
        },
      });
    } catch (e) {}

    return { success: true, message: `Product ${product.brandName} removed successfully` };
  }

  /**
   * Fast paginated lab documentation query (supports 100,000+ products via GIN trigram indexes)
   */
  async getPaginatedLabDocuments(query: {
    laboratory?: string;
    search?: string;
    category?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 25));
    const skip = (page - 1) * limit;

    const andConditions: any[] = [
      { isCurrent: true },
      {
        OR: [
          { deleteStatus: null },
          { deleteStatus: { notIn: ['DELETED', 'APPROVED'] } },
        ],
      },
    ];

    if (query.laboratory && query.laboratory.toUpperCase() !== 'ALL') {
      andConditions.push({
        product: {
          laboratory: query.laboratory.toUpperCase(),
        },
      });
    }

    if (query.category && query.category.toUpperCase() !== 'ALL') {
      andConditions.push({
        category: { equals: query.category, mode: 'insensitive' },
      });
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      andConditions.push({
        OR: [
          { productName: { contains: q, mode: 'insensitive' } },
          { title: { contains: q, mode: 'insensitive' } },
          { documentNumber: { contains: q, mode: 'insensitive' } },
          { versionNumber: { contains: q, mode: 'insensitive' } },
          { productCode: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    const where = { AND: andConditions };

    const [total, docs] = await Promise.all([
      prisma.productDocument.count({ where }),
      prisma.productDocument.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          product: {
            select: {
              id: true,
              brandName: true,
              genericName: true,
              laboratory: true,
              labName: true,
              atmCode: true,
              status: true,
            },
          },
        },
      }),
    ]);

    return {
      data: docs,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

export const productsService = new ProductsService();

