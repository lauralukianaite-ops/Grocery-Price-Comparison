import Hero from "../components/home/Hero";
import HomeSearch from "../components/home/HomeSearch";
import { useBasketStore } from "../features/basket";
import { useItemSearch } from "../features/catalog";

export default function HomePage() {
  const { search, dismiss, items, isLoading, error, hasSearched } = useItemSearch();
  const addProduct = useBasketStore((state) => state.addProduct);

  return (
    <main id="main-content" tabIndex="-1">
      <Hero>
        <HomeSearch
          onSearch={search}
          onDismiss={dismiss}
          onAddProduct={addProduct}
          searchState={{ items, isLoading, error, hasSearched }}
        />
      </Hero>
    </main>
  );
}
