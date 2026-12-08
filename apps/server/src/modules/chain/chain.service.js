import { Parser } from "@json2csv/plainjs";
import { NotFoundError } from "../../shared/errors/NotFoundError.js";
import { buildPaginationMeta } from "../../shared/utils/buildPaginationMeta.js";
import { sanitizeCsvCell } from "../../shared/utils/sanitizeCsvCell.js";

export class ChainService {
  constructor(
    chainRepository,
    imageRepository,
    marketRepository,
    marketProductRepository,
    imageService,
    orphanProductService,
    priceHistoryRepository = null,
  ) {
    this.chainRepository = chainRepository;
    this.imageRepository = imageRepository;
    this.marketRepository = marketRepository;
    this.marketProductRepository = marketProductRepository;
    this.imageService = imageService;
    this.orphanProductService = orphanProductService;
    this.priceHistoryRepository = priceHistoryRepository;
  }

  async getAllChains({ page, limit, name }) {
    const { docs, total } = await this.chainRepository.findAll({
      page,
      limit,
      filter: { name },
    });
    return {
      data: docs,
      pagination: buildPaginationMeta({ total, page, limit }),
    };
  }

  async getChainById(id) {
    const chain = await this.chainRepository.findById(id);
    if (!chain) throw new NotFoundError(`No chain matches ID ${id}.`);
    return chain;
  }

  async createChain({ name, image }) {
    const imageExists = await this.imageRepository.findById(image);
    if (!imageExists) throw new NotFoundError("Selected image not found.");
    return this.chainRepository.create({ name, image });
  }

  async updateChain(id, { name, image }) {
    const chain = await this.chainRepository.findById(id);
    if (!chain) throw new NotFoundError(`No chain matches ID ${id}.`);

    if (name) chain.name = name;

    if (image) {
      const imageExists = await this.imageRepository.findById(image);
      if (!imageExists) throw new NotFoundError("Selected image not found.");
      chain.image = image;
    }

    return this.chainRepository.save(chain);
  }

  async deleteChain(id) {
    const chain = await this.chainRepository.findById(id);
    if (!chain) throw new NotFoundError(`No chain matches ID ${id}.`);

    const markets = await this.marketRepository.findByChain(id);
    const productIds = [];
    for (const market of markets) {
      productIds.push(
        ...(await this.marketProductRepository.findProductIdsByMarket(market._id)),
      );
      await this.marketProductRepository.deleteByMarket(market._id);
      await this.priceHistoryRepository?.deleteByMarket(market._id);
      await this.marketRepository.delete(market);
    }
    await this.chainRepository.delete(chain);
    await this.orphanProductService.removeOrphans(productIds);
    await this.imageService.deleteIfUnused(chain.image?._id ?? chain.image);
  }

  async generateReport() {
    const marketsData = await this.marketRepository.findAllForReport();

    const rows = marketsData.map(
      ({ name, location, chain, marketProducts }) => {
        const productsData = (marketProducts ?? [])
          .filter((mp) => mp.product?.title)
          .map((mp) => `${mp.product.title}, ${mp.price} ден`)
          .join("\n");
        return {
          market: sanitizeCsvCell(name),
          chain: sanitizeCsvCell(chain?.name || ""),
          location: location.join(", "),
          image: chain?.image
            ? sanitizeCsvCell(`${process.env.SERVER_ORIGIN}/uploads/${chain.image.filename}`)
            : "",
          products: sanitizeCsvCell(productsData),
        };
      },
    );

    const parser = new Parser({
      fields: ["market", "chain", "location", "image", "products"],
    });

    return parser.parse(rows);
  }
}
