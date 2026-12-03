"use client";
import { useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { TourCard } from "@/components/TourCard";
import  FilterSidebar  from "@/components/FilterSidebar";
import  SearchAndSort  from "@/components/SearchAndSort";
import { Tour, TourCategory, TourRegion, TransportType } from "@/data/tours";
import { isTripStyle } from "@/lib/package";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
const ITEMS_PER_PAGE = 12;

function ToursContent({ tours }: { tours: Tour[] }) {
  const searchParams = useSearchParams();

  // Filter states
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 1000000]);
  const [selectedCategories, setSelectedCategories] = useState<TourCategory[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<TourRegion[]>([]);
  const [selectedTransport, setSelectedTransport] = useState<TransportType[]>([]);
  const [selectedDuration, setSelectedDuration] = useState("all");
  // T-71 (BR-135): "all", or one trip style. It is read from the address as ?style=Comfort, so a filtered list can be shared.
  const [selectedStyle, setSelectedStyle] = useState("all");

  // Search and sort states
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("latest");
  const [view, setView] = useState<"grid" | "list">("grid");

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);

  const regionQuery = searchParams.get("regions");
  const regionSingle = searchParams.get("region");
  const durationQuery = searchParams.get("duration");
  const categoryQuery = searchParams.get("category");
  const transportQuery = searchParams.get("transport");
  const styleQuery = searchParams.get("style");
  // The style is read on its own, apart from the other filters: choosing a style rewrites the address, and that
  // must not read the region, duration, category, and transport from the address again.
  const queryKey = [regionQuery, regionSingle, durationQuery, categoryQuery, transportQuery].join("|");
  const [appliedQuery, setAppliedQuery] = useState<string | null>(null);
  if (queryKey !== appliedQuery) {
    setAppliedQuery(queryKey);
    if (regionQuery) {
      setSelectedRegions(decodeURIComponent(regionQuery).split(",") as TourRegion[]);
    } else if (regionSingle) {
      setSelectedRegions([regionSingle as TourRegion]);
    }
    if (durationQuery) setSelectedDuration(durationQuery);
    if (categoryQuery) setSelectedCategories([categoryQuery as TourCategory]);
    if (transportQuery) setSelectedTransport([transportQuery as TransportType]);
  }
  const [appliedStyle, setAppliedStyle] = useState<string | null>(null);
  if (styleQuery !== appliedStyle) {
    setAppliedStyle(styleQuery);
    // A style that is not one of the four is ignored.
    if (isTripStyle(styleQuery)) setSelectedStyle(styleQuery);
  }

  // Handle category toggle
  const handleCategoryChange = (category: TourCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(category)
        ? prev.filter((c) => c !== category)
        : [...prev, category]
    );
  };

  // Handle region toggle
  const handleRegionChange = (region: TourRegion) => {
    setSelectedRegions((prev) =>
      prev.includes(region)
        ? prev.filter((r) => r !== region)
        : [...prev, region]
    );
  };

  // Handle transport toggle
  const handleTransportChange = (transport: TransportType) => {
    setSelectedTransport((prev) =>
      prev.includes(transport)
        ? prev.filter((t) => t !== transport)
        : [...prev, transport]
    );
  };

  // The style is also written to the address, so the filtered list can be shared.
  const handleStyleChange = (value: string) => {
    const next = isTripStyle(value) ? value : "all";
    setSelectedStyle(next);
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("style");
    else url.searchParams.set("style", next);
    window.history.replaceState(null, "", url);
  };

  // Clear all filters, and take every filter out of the address too: region, duration, category, transport, and style.
  // Without that, the address would put them back.
  const handleClearFilters = () => {
    setSelectedStyle("all");
    const url = new URL(window.location.href);
    for (const name of ["region", "regions", "duration", "category", "transport", "style"]) url.searchParams.delete(name);
    window.history.replaceState(null, "", url);
    setPriceRange([0, 1000000]);
    setSelectedCategories([]);
    setSelectedRegions([]);
    setSelectedTransport([]);
    setSelectedDuration("all");
    setSearchQuery("");
  };

  // Filter and sort tours
  const filteredTours = useMemo(() => {
    let result = [...tours];

    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (tour) =>
          tour.name.toLowerCase().includes(query) ||
          tour.location.toLowerCase().includes(query)
      );
    }

    // Price filter
    result = result.filter(
      (tour) => tour.basePrice >= priceRange[0] && tour.basePrice <= priceRange[1]
    );

    // Category filter
    if (selectedCategories.length > 0) {
      result = result.filter((tour) =>
        tour.categories.some((cat) => selectedCategories.includes(cat))
      );
    }

    // Region filter
    if (selectedRegions.length > 0) {
      result = result.filter((tour) => selectedRegions.includes(tour.region));
    }

    // Transport filter
    if (selectedTransport.length > 0) {
      result = result.filter((tour) => selectedTransport.includes(tour.transport));
    }

    // Style filter: a tour with no style is not listed
    if (isTripStyle(selectedStyle)) {
      result = result.filter((tour) => tour.style === selectedStyle);
    }

    // Duration filter
    if (selectedDuration !== "all") {
      const [min, max] = selectedDuration.split("-").map(Number);
      result = result.filter(
        (tour) => tour.duration >= min && tour.duration <= max
      );
    }

    // Sorting
    switch (sortBy) {
      case "oldest":
        result.reverse();
        break;
      case "price-low":
        result.sort((a, b) => a.basePrice - b.basePrice);
        break;
      case "price-high":
        result.sort((a, b) => b.basePrice - a.basePrice);
        break;
      default: // latest
        break;
    }

    return result;
  }, [tours, searchQuery, priceRange, selectedCategories, selectedRegions, selectedTransport, selectedDuration, selectedStyle, sortBy]);

  const filterKey = [
    searchQuery,
    priceRange.join(","),
    selectedCategories.join(","),
    selectedRegions.join(","),
    selectedTransport.join(","),
    selectedDuration,
    selectedStyle,
    sortBy,
  ].join("|");
  const [appliedFilter, setAppliedFilter] = useState(filterKey);
  if (filterKey !== appliedFilter) {
    setAppliedFilter(filterKey);
    setCurrentPage(1);
  }

  // Pagination calculations
  const totalPages = Math.ceil(filteredTours.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const paginatedTours = filteredTours.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-background">
    

      {/* Hero Section */}
      {/* <section className="bg-secondary px-4 py-12 text-center">
        <h1 className="mb-2 text-3xl font-bold text-secondary-foreground md:text-4xl">
          Explore Our Tours
        </h1>
        <p className="mx-auto max-w-2xl text-secondary-foreground/80">
          Discover extraordinary destinations with our curated collection of premium tours
        </p>
      </section> */}
    <section className="relative bg-navy py-12 text-center text-white">
        <div className="bg-navy" />
        <motion.div
          className="container relative mx-auto px-4"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <span className="mb-3 inline-block rounded-full bg-gold/90 px-4 py-1.5 text-sm font-semibold text-white">
            Tours
          </span>
          <h1 className="text-3xl font-bold text-white md:text-5xl">
            Explore Our Tours
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-white/70">
             Discover extraordinary destinations with our curated collection of premium tours
          </p>
        </motion.div>
      </section>
      {/* Main Content */}
      <div className="container mx-auto flex items-start px-4 py-8 gap-0">
        {/* Filter Sidebar */}
        <FilterSidebar
          tours={tours}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          priceRange={priceRange}
          onPriceRangeChange={setPriceRange}
          selectedCategories={selectedCategories}
          onCategoryChange={handleCategoryChange}
          selectedRegions={selectedRegions}
          onRegionChange={handleRegionChange}
          selectedTransport={selectedTransport}
          onTransportChange={handleTransportChange}
          selectedDuration={selectedDuration}
          onDurationChange={setSelectedDuration}
          selectedStyle={selectedStyle}
          onStyleChange={handleStyleChange}
          onClearFilters={handleClearFilters}
       
        />

        {/* Main Content Area */}
        <main className="flex-1 lg:pl-8">
          {/* Search and Sort */}
          <SearchAndSort
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            sortBy={sortBy}
            onSortChange={setSortBy}
            view={view}
            onViewChange={setView}
            onFilterClick={() => setSidebarOpen(true)}
            resultCount={filteredTours.length}
          />

          {/* Tour Grid/List */}
          {filteredTours.length > 0 ? (
            <>
              <div
                className={cn(
                  "grid gap-6",
                  view === "grid"
                    ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 text-gold"
                    : "grid-cols-1"
                )}
              >
                {paginatedTours.map((tour, index) => (
                  <div
                    key={tour.id}
                    className="animate-fade-in"
                    style={{ animationDelay: `${index * 0.05}s` }}
                  >
                    <TourCard tour={tour} view={view} />
                  </div>
                ))}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="mt-8 flex flex-col items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>

                    {/* Page Numbers */}
                    <div className="flex items-center gap-1">
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                        // Show first page, last page, current page, and pages around current
                        const showPage =
                          page === 1 ||
                          page === totalPages ||
                          Math.abs(page - currentPage) <= 1;

                        const showEllipsis =
                          (page === 2 && currentPage > 3) ||
                          (page === totalPages - 1 && currentPage < totalPages - 2);

                        if (showEllipsis && !showPage) {
                          return (
                            <span key={page} className="px-2 text-muted-foreground">
                              ...
                            </span>
                          );
                        }

                        if (!showPage) return null;

                        return (
                          <Button
                            key={page}
                            variant={currentPage === page ? "default" : "outline"}
                            size="sm"
                            onClick={() => handlePageChange(page)}
                            className={cn(
                              "min-w-[2.5rem]",
                              currentPage === page && "bg-navy text-cream hover:bg-navy-light"
                            )}
                          >
                            {page}
                          </Button>
                        );
                      })}
                    </div>

                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>

                  <p className="text-sm text-muted-foreground">
                    Showing {startIndex + 1}-{Math.min(endIndex, filteredTours.length)} of {filteredTours.length} tours
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center">
              <p className="text-lg font-medium text-muted-foreground">
                No tours found matching your criteria.
              </p>
              <button
                onClick={handleClearFilters}
                className="mt-4 text-primary underline hover:no-underline"
              >
                Clear all filters
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function Tours({ tours }: { tours: Tour[] }) {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background">
        <section className="bg-secondary px-4 py-12 text-center">
          <h1 className="mb-2 text-3xl font-bold text-secondary-foreground md:text-4xl">
            Explore Our Tours
          </h1>
          <p className="mx-auto max-w-2xl text-secondary-foreground/80">
            Loading tours...
          </p>
        </section>
      </div>
    }>
      <ToursContent tours={tours} />
    </Suspense>
  );
}
