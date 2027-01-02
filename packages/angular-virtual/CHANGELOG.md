# @tanstack/angular-virtual

## 6.2.8

### Patch Changes

- Updated dependencies [[`e33aadb`](https://github.com/TanStack/virtual/commit/e33aadb0a3b8a42d2ecf8d86895c649cff03d90d), [`833b71a`](https://github.com/TanStack/virtual/commit/833b71ad77d1e1dff8ff2d3de4f0196d8d3bb97f), [`7946eab`](https://github.com/TanStack/virtual/commit/7946eabedff253344d4b76f8fb3f1252410ffca0), [`660b5d3`](https://github.com/TanStack/virtual/commit/660b5d304745e76b01c62a723cd1bc30058dd31e), [`f8a3e96`](https://github.com/TanStack/virtual/commit/f8a3e96cc7cbf81f48b2ae3fdaca6b70dcea48b3), [`e33a062`](https://github.com/TanStack/virtual/commit/e33a062485be01fa953d549cd7f7fbd54c842edc), [`39ecaa1`](https://github.com/TanStack/virtual/commit/39ecaa1a894a2cd3281c1bfee924c2dd4cbb2180), [`bd79012`](https://github.com/TanStack/virtual/commit/bd79012dafc59d8e0087567a8697fbeaa7fdd0e5), [`6b26f41`](https://github.com/TanStack/virtual/commit/6b26f41e6450c6ef83d0caf074f94c79840c6936)]:
  - @tanstack/virtual-core@3.22.6

## 6.2.7

### Patch Changes

- Updated dependencies [[`981e0a2`](https://github.com/TanStack/virtual/commit/981e0a230cf5048f33530b9b51ea50b6528dcfb5), [`952b6be`](https://github.com/TanStack/virtual/commit/952b6bef72c11851fbfe2461729318ff827e5b8e), [`fc90412`](https://github.com/TanStack/virtual/commit/fc90412157ab4f1b641ae1799b3167f6f8e2d5d8), [`ed71118`](https://github.com/TanStack/virtual/commit/ed71118989dc6239b4ec4a31d636a4598e969541), [`489ff47`](https://github.com/TanStack/virtual/commit/489ff476f3e58a63fffdaec16b23baa39ea43b78)]:
  - @tanstack/virtual-core@3.22.5

## 6.2.6

### Patch Changes

- [#1503](https://github.com/TanStack/virtual/pull/1503) [`f32e3ae`](https://github.com/TanStack/virtual/commit/f32e3ae7d0a08e375faf7699c36f94282996f708) - Allow assigning `shouldAdjustScrollPositionOnItemSizeChange` on an Angular virtualizer, as the docs show. It threw a `TypeError` before. An assignment made before the instance exists, such as in a constructor whose options read a required input, is applied when the instance is created.

- Updated dependencies [[`d334b25`](https://github.com/TanStack/virtual/commit/d334b2596230ce3660516fed3cd0bd32880fe50b)]:
  - @tanstack/virtual-core@3.22.4

## 6.2.5

### Patch Changes

- Updated dependencies [[`a613bb9`](https://github.com/TanStack/virtual/commit/a613bb972877c87adc0a49bab2dc54488e207691), [`98eb1a5`](https://github.com/TanStack/virtual/commit/98eb1a5f977892eaa388d1e63c1ce0c3c6ccbf5b), [`ac5b977`](https://github.com/TanStack/virtual/commit/ac5b9776d421865e62e01e6a129b71c837e35257), [`cf60229`](https://github.com/TanStack/virtual/commit/cf60229e1a17cb9faa1e79d0d5fae26efae74f29)]:
  - @tanstack/virtual-core@3.22.3

## 6.2.4

### Patch Changes

- [#1486](https://github.com/TanStack/virtual/pull/1486) [`de7d70c`](https://github.com/TanStack/virtual/commit/de7d70c1d9ae4866174de5234e5a37a4be002f5d) - Track `isAtEnd()` and `getDistanceFromEnd()` in Angular `computed()` and `effect()`, so they update as the list scrolls instead of keeping their first value.

- [#1488](https://github.com/TanStack/virtual/pull/1488) [`fcdad93`](https://github.com/TanStack/virtual/commit/fcdad9382319320e17292052b61f29bb6eb68a71) - Track `getVirtualIndexes()` in Angular `computed()` and `effect()`, so it updates as the list scrolls instead of keeping its first value.

- Updated dependencies [[`b5d7354`](https://github.com/TanStack/virtual/commit/b5d7354f0baf563ac860302f33610d0239315211), [`152e9cc`](https://github.com/TanStack/virtual/commit/152e9cc944e795ab621159f39f93aef9d1a38c1f), [`8e2ff03`](https://github.com/TanStack/virtual/commit/8e2ff03ca3bc0abddf3efe2657f1dde1a61e3a67)]:
  - @tanstack/virtual-core@3.22.2

## 6.2.3

### Patch Changes

- Updated dependencies [[`c36f274`](https://github.com/TanStack/virtual/commit/c36f2748ea4286ae3d1baa639cbac99ec28a9351)]:
  - @tanstack/virtual-core@3.22.1

## 6.2.2

### Patch Changes

- Updated dependencies [[`3946d03`](https://github.com/TanStack/virtual/commit/3946d0383fee1b18af1ae95d2620ba0138d1ac91), [`09f861e`](https://github.com/TanStack/virtual/commit/09f861e0aaf2e1acc04ab8934d8c4b1d9cacc0e5), [`4e956c2`](https://github.com/TanStack/virtual/commit/4e956c2f4e363fe592e1c7636b242c7cbbb0a084), [`1b342ce`](https://github.com/TanStack/virtual/commit/1b342cec3a2c50e117b90508612d3e377fe3d566), [`3ff5e55`](https://github.com/TanStack/virtual/commit/3ff5e55a4198761f7254b9902a8660093efe78e5), [`0c1cfc9`](https://github.com/TanStack/virtual/commit/0c1cfc988316d9932f530067ec804a1b90f5220b), [`acad66f`](https://github.com/TanStack/virtual/commit/acad66f1dcc433ef4437bbd3cffcc5f2b5ee2708)]:
  - @tanstack/virtual-core@3.22.0

## 6.2.1

### Patch Changes

- Updated dependencies [[`b5dc193`](https://github.com/TanStack/virtual/commit/b5dc193fbbabf121bb189ee21256d20273088533), [`ba8a6ea`](https://github.com/TanStack/virtual/commit/ba8a6ea8756e16663c43b55a61aac8af31e11de9), [`9e81aac`](https://github.com/TanStack/virtual/commit/9e81aac3c3e6e8795a9be69c277fb57bc57bda2c), [`ac3748f`](https://github.com/TanStack/virtual/commit/ac3748fbecb42f16068403529ffb8de5fdeeb78e), [`5b3bdcf`](https://github.com/TanStack/virtual/commit/5b3bdcfb33616d7e748a1731aebfdae225ca8ce9), [`f0b539e`](https://github.com/TanStack/virtual/commit/f0b539efd00cd6a87e2f65b1b40892e913ee4e3d), [`96a9352`](https://github.com/TanStack/virtual/commit/96a9352b93dc903714ea0b9785ff19d79bb77f75), [`426e054`](https://github.com/TanStack/virtual/commit/426e054a4c5d646bceb44217a8b4c24ae422ee60)]:
  - @tanstack/virtual-core@3.21.1

## 6.2.0

### Minor Changes

- [#1140](https://github.com/TanStack/virtual/pull/1140) [`c5f49ba`](https://github.com/TanStack/virtual/commit/c5f49ba82a267fd2a510cb4dc47f229648c19b87) - Add an optional `TKey` type parameter to `VirtualItem`, `VirtualizerOptions`, `Virtualizer` and the adapters, to narrow the type of `virtualItem.key`, for Vue's `key` or `@types/react` versions that don't accept `bigint` keys, eg. `useVirtualizer<HTMLDivElement, HTMLDivElement, string>(...)`. It's not inferred from `getItemKey`, so existing code keeps the default `Key` type.

### Patch Changes

- Updated dependencies [[`c5f49ba`](https://github.com/TanStack/virtual/commit/c5f49ba82a267fd2a510cb4dc47f229648c19b87), [`f745afa`](https://github.com/TanStack/virtual/commit/f745afa8a9dd1eb84831f493411d6f7d7d24a8f6)]:
  - @tanstack/virtual-core@3.21.0

## 6.1.20

### Patch Changes

- Updated dependencies [[`7f660bb`](https://github.com/TanStack/virtual/commit/7f660bb651f875005b43dc2fa5b8dd4d46d808f8), [`b1c8aec`](https://github.com/TanStack/virtual/commit/b1c8aecbf01c276c740cd4868d9667995662181b), [`39e7413`](https://github.com/TanStack/virtual/commit/39e74132ebc8a0c20437b5f78e675c5d462a993a), [`c46d55f`](https://github.com/TanStack/virtual/commit/c46d55f6f0dec37e8c37dda2554fddaa20619a82)]:
  - @tanstack/virtual-core@3.20.0

## 6.1.19

### Patch Changes

- [#1429](https://github.com/TanStack/virtual/pull/1429) [`b5d5bf5`](https://github.com/TanStack/virtual/commit/b5d5bf53f74b1127e9741b0fae868ac7238786ed) - Support `isRtl` on horizontal window virtualizers. In a `dir="rtl"` document `window.scrollX` is 0 at the start and negative towards the end, like an RTL element's `scrollLeft`, but the window was read and written as is: scrolling never advanced the range and `scrollToIndex`, `scrollToOffset` and `scrollBy` were clamped to the start. The window offset is now negated under `isRtl`, as for elements, and so is the `window.scrollX` the window virtualizers read for their default `initialOffset`.

- Updated dependencies [[`f0e4273`](https://github.com/TanStack/virtual/commit/f0e4273c94555a2a7f7b5491583ac43ce8b05177), [`4c7bc6a`](https://github.com/TanStack/virtual/commit/4c7bc6ab3e23f80e5ee7312b7f7a09e945ac4a38), [`81d7767`](https://github.com/TanStack/virtual/commit/81d7767d09551f754bcb015ddee7b0d545679f50), [`b5d5bf5`](https://github.com/TanStack/virtual/commit/b5d5bf53f74b1127e9741b0fae868ac7238786ed)]:
  - @tanstack/virtual-core@3.19.18

## 6.1.18

### Patch Changes

- Updated dependencies [[`264aba1`](https://github.com/TanStack/virtual/commit/264aba1c96baf1086d79b466bbf495536db55607), [`181257e`](https://github.com/TanStack/virtual/commit/181257e734ca8df0c32e53f4ae41c648957508b7), [`ff96797`](https://github.com/TanStack/virtual/commit/ff967974a7b906cb9e483ffafde89f585f8149a6)]:
  - @tanstack/virtual-core@3.19.17

## 6.1.17

### Patch Changes

- Updated dependencies [[`09ee96c`](https://github.com/TanStack/virtual/commit/09ee96c33f19b146f19bdc5cd4e5b9414dbebca1)]:
  - @tanstack/virtual-core@3.19.16

## 6.1.16

### Patch Changes

- Updated dependencies [[`f78d04a`](https://github.com/TanStack/virtual/commit/f78d04a7af537c4b14de79d11ca4750e0ed01266), [`5a6a279`](https://github.com/TanStack/virtual/commit/5a6a279dfd1856a4a33794d75504f52a60cb828f)]:
  - @tanstack/virtual-core@3.19.15

## 6.1.15

### Patch Changes

- Updated dependencies [[`38ca5d9`](https://github.com/TanStack/virtual/commit/38ca5d9cf968f4d9581509bd553c4aee2fdafc78), [`d40d8c8`](https://github.com/TanStack/virtual/commit/d40d8c8fd584b0db9fedbdef4f1fc961e65b380d), [`4f32cb3`](https://github.com/TanStack/virtual/commit/4f32cb3168dc3beaa30c91535466d6c0d3844e31)]:
  - @tanstack/virtual-core@3.19.14

## 6.1.14

### Patch Changes

- Updated dependencies [[`df00c7f`](https://github.com/TanStack/virtual/commit/df00c7f30ddff82d322e58a51860172550dba51b), [`c8ec72d`](https://github.com/TanStack/virtual/commit/c8ec72d15cb0bf91dd61d27f4470896beeebf481)]:
  - @tanstack/virtual-core@3.19.13

## 6.1.13

### Patch Changes

- [#1383](https://github.com/TanStack/virtual/pull/1383) [`b883a1c`](https://github.com/TanStack/virtual/commit/b883a1cc6f45b62505a9490ed72b0f56c2ada6c9) - Seed a horizontal window virtualizer's default `initialOffset` from `window.scrollX` instead of `window.scrollY`, matching `observeWindowOffset` and the Marko adapter. A horizontal list mounted on a page that was scrolled down no longer renders the columns at the vertical scroll position until the first scroll event.

- Updated dependencies [[`23026e2`](https://github.com/TanStack/virtual/commit/23026e2b93c076a0c5cd48985890c26be3520697), [`b0132f7`](https://github.com/TanStack/virtual/commit/b0132f7940a2eeac8622aa4d50b3147bcf85f1df), [`508bf45`](https://github.com/TanStack/virtual/commit/508bf45ec674cf83ed68678615e7e9f767a043ad), [`54a3f7d`](https://github.com/TanStack/virtual/commit/54a3f7d3cc32b373187b3802d81cb4b24ae08b0b)]:
  - @tanstack/virtual-core@3.19.12

## 6.1.12

### Patch Changes

- Updated dependencies [[`acaef5e`](https://github.com/TanStack/virtual/commit/acaef5ef7fc2ed86f10fad660b2e21c9285027b5), [`bd08fe5`](https://github.com/TanStack/virtual/commit/bd08fe5b4e798fb12f54ba1e28d31f15482e43a6)]:
  - @tanstack/virtual-core@3.19.11

## 6.1.11

### Patch Changes

- Updated dependencies [[`9d7ff67`](https://github.com/TanStack/virtual/commit/9d7ff6781767f1b9ea30ef69f42d72d8524ab75d)]:
  - @tanstack/virtual-core@3.19.10

## 6.1.10

### Patch Changes

- Updated dependencies [[`35ad56d`](https://github.com/TanStack/virtual/commit/35ad56db40da52b9c43f226ca60c8267cf1d4c53), [`979c1b4`](https://github.com/TanStack/virtual/commit/979c1b46e0b32e3cdfbe634484b9a95b6b5a191e)]:
  - @tanstack/virtual-core@3.19.9

## 6.1.9

### Patch Changes

- Updated dependencies [[`2343004`](https://github.com/TanStack/virtual/commit/23430040447e24bcfdd9665bd6b6c67d8fefd0ea)]:
  - @tanstack/virtual-core@3.19.8

## 6.1.8

### Patch Changes

- Updated dependencies [[`887e971`](https://github.com/TanStack/virtual/commit/887e97172207c28d12bf9a0df8a842e261565a42), [`5d51f1d`](https://github.com/TanStack/virtual/commit/5d51f1d972c8c22b9cb0b767741a9c544bd89299)]:
  - @tanstack/virtual-core@3.19.7

## 6.1.7

### Patch Changes

- Updated dependencies [[`05bb4d3`](https://github.com/TanStack/virtual/commit/05bb4d3e75359442e7a650f1814bd496e382bc3d)]:
  - @tanstack/virtual-core@3.19.6

## 6.1.6

### Patch Changes

- Updated dependencies [[`56b2a63`](https://github.com/TanStack/virtual/commit/56b2a63d2336907659d87125b072fa11e4ac9046), [`d2c7911`](https://github.com/TanStack/virtual/commit/d2c7911d6b749aaa47e9aab1dc10125040363bd0), [`9c762fe`](https://github.com/TanStack/virtual/commit/9c762fe49021b602b1109e471ba38e3065cba5b5), [`6789f7a`](https://github.com/TanStack/virtual/commit/6789f7affc32c3fe77d8ed5b3b9d7c274d158be9), [`77cb05e`](https://github.com/TanStack/virtual/commit/77cb05eef131699bcef0f0a5877b60503e54a366), [`4a1a4fd`](https://github.com/TanStack/virtual/commit/4a1a4fdae1fa86cdda6603194876399f6651630d), [`3c61b6e`](https://github.com/TanStack/virtual/commit/3c61b6e30723e6af24d375ea1c5221d12a2e894d), [`9c762fe`](https://github.com/TanStack/virtual/commit/9c762fe49021b602b1109e471ba38e3065cba5b5)]:
  - @tanstack/virtual-core@3.19.5

## 6.1.5

### Patch Changes

- Updated dependencies [[`269e8ed`](https://github.com/TanStack/virtual/commit/269e8ed12db0b9ce55543da5b0bb1082a6296aac)]:
  - @tanstack/virtual-core@3.19.4

## 6.1.4

### Patch Changes

- Updated dependencies [[`f211d3a`](https://github.com/TanStack/virtual/commit/f211d3a64de6cbdd85469c9b97959db65df32eb6)]:
  - @tanstack/virtual-core@3.19.3

## 6.1.3

### Patch Changes

- Updated dependencies [[`3800fb3`](https://github.com/TanStack/virtual/commit/3800fb3e76aa7e86bc8a8eba7ddde84aef3066eb), [`cb510cb`](https://github.com/TanStack/virtual/commit/cb510cbb50a3e10eaaa7ff8c3c51f320d1224c79)]:
  - @tanstack/virtual-core@3.19.2

## 6.1.2

### Patch Changes

- Updated dependencies [[`7aa34f6`](https://github.com/TanStack/virtual/commit/7aa34f62587aab20938dbc84ba88a25e59552036), [`e7a0a92`](https://github.com/TanStack/virtual/commit/e7a0a92e4bec5ecd0a37659e951c8e8ff72e0207)]:
  - @tanstack/virtual-core@3.19.1

## 6.1.1

### Patch Changes

- Updated dependencies [[`28a2174`](https://github.com/TanStack/virtual/commit/28a21741bcc5055bbda9891655630989dc6b7517), [`92c697f`](https://github.com/TanStack/virtual/commit/92c697f7b9c5189137b14f0b0fb41a29eddedbc6)]:
  - @tanstack/virtual-core@3.19.0

## 6.1.0

### Minor Changes

- [#1300](https://github.com/TanStack/virtual/pull/1300) [`43675bc`](https://github.com/TanStack/virtual/commit/43675bc42e3043cb2cea4dba015df077d9813602) - feat(virtual-core): add `cancelScroll()` to stop an in-flight `scrollToIndex` / `scrollToOffset` / `scrollBy` / `scrollToEnd` from correcting toward its target, so a user gesture can take over the viewport ([#1285](https://github.com/TanStack/virtual/issues/1285))

### Patch Changes

- Updated dependencies [[`43675bc`](https://github.com/TanStack/virtual/commit/43675bc42e3043cb2cea4dba015df077d9813602), [`9df47a3`](https://github.com/TanStack/virtual/commit/9df47a3215f3fb3d182442316d058e2a96696e4f), [`c644f10`](https://github.com/TanStack/virtual/commit/c644f1096c9f4d8221d92862afdc9316b17df62a), [`2a631f4`](https://github.com/TanStack/virtual/commit/2a631f46f4366227533f45604af3db8e60deb70f)]:
  - @tanstack/virtual-core@3.18.0

## 6.0.6

### Patch Changes

- Updated dependencies [[`06d1b6b`](https://github.com/TanStack/virtual/commit/06d1b6bf8f61f203556a8fb21a6639600c9751a0), [`2c0a0ea`](https://github.com/TanStack/virtual/commit/2c0a0ea101c360ea15832c060008aa163cae2f7c)]:
  - @tanstack/virtual-core@3.17.11

## 6.0.5

### Patch Changes

- Updated dependencies [[`ab3278c`](https://github.com/TanStack/virtual/commit/ab3278cbe7b9a895ecdde263ad3c55c868b85d74)]:
  - @tanstack/virtual-core@3.17.10

## 6.0.4

### Patch Changes

- Updated dependencies [[`4a0adf3`](https://github.com/TanStack/virtual/commit/4a0adf3e3ba46968e0e6ba66471253e467babe55)]:
  - @tanstack/virtual-core@3.17.9

## 6.0.3

### Patch Changes

- Updated dependencies [[`a0a411e`](https://github.com/TanStack/virtual/commit/a0a411e06f7334a063422de35d59b12b264b3573), [`d2cf98b`](https://github.com/TanStack/virtual/commit/d2cf98beea1696c7187c06b57c9e724d1957963c)]:
  - @tanstack/virtual-core@3.17.8

## 6.0.2

### Patch Changes

- Updated dependencies [[`a5417b4`](https://github.com/TanStack/virtual/commit/a5417b4b0d3c82876747bb9635db7239c28d3e44)]:
  - @tanstack/virtual-core@3.17.7

## 6.0.1

### Patch Changes

- Updated dependencies [[`7ae32b5`](https://github.com/TanStack/virtual/commit/7ae32b55887fd044a48c788546cd940279b338e0)]:
  - @tanstack/virtual-core@3.17.6

## 6.0.0

### Major Changes

- [#1228](https://github.com/TanStack/virtual/pull/1228) [`ba5c47a`](https://github.com/TanStack/virtual/commit/ba5c47a93f597f8370bc9e0119d505551c962a09) - require angular 20 and up following their lts

### Patch Changes

- Updated dependencies [[`1e3b908`](https://github.com/TanStack/virtual/commit/1e3b908705e04e45be2615f2277580cb09f5cdef), [`7dcfc07`](https://github.com/TanStack/virtual/commit/7dcfc07b877479697124157d3124c09537b87a75)]:
  - @tanstack/virtual-core@3.17.5

## 5.0.8

### Patch Changes

- Updated dependencies [[`6cbecd8`](https://github.com/TanStack/virtual/commit/6cbecd887df56faaee3b6a81a1aae8049de0671e), [`d49cc52`](https://github.com/TanStack/virtual/commit/d49cc526fe248be7b5ad97ec6ac814db8271b0d0), [`cf7834d`](https://github.com/TanStack/virtual/commit/cf7834daade953fea5dfd2ab5685c15771ca300a)]:
  - @tanstack/virtual-core@3.17.4

## 5.0.7

### Patch Changes

- Updated dependencies [[`767ead4`](https://github.com/TanStack/virtual/commit/767ead46e4fab761fd6e15bcf281486042723152), [`bc8643b`](https://github.com/TanStack/virtual/commit/bc8643b7579e10e512654f58269de13d98b48781)]:
  - @tanstack/virtual-core@3.17.3

## 5.0.6

### Patch Changes

- Updated dependencies [[`b04f9ee`](https://github.com/TanStack/virtual/commit/b04f9ee48f0812e89156c1dac1fa58277cc32464), [`37be284`](https://github.com/TanStack/virtual/commit/37be28427ba52399ce8884e0006933e83f2645e9)]:
  - @tanstack/virtual-core@3.17.2

## 5.0.5

### Patch Changes

- Updated dependencies [[`ef69ea3`](https://github.com/TanStack/virtual/commit/ef69ea31738caa2819142e922efa03d3c408e25c)]:
  - @tanstack/virtual-core@3.17.1

## 5.0.4

### Patch Changes

- Updated dependencies [[`c0b84c8`](https://github.com/TanStack/virtual/commit/c0b84c83f03de1244649f9838a408faf75ed29c9), [`fbf3bdb`](https://github.com/TanStack/virtual/commit/fbf3bdbe38a2b1bf22c65a89752b7b9c07a77266)]:
  - @tanstack/virtual-core@3.17.0

## 5.0.3

### Patch Changes

- Updated dependencies [[`c746841`](https://github.com/TanStack/virtual/commit/c7468416354c203cd7cc952da5997073394224fb)]:
  - @tanstack/virtual-core@3.16.1

## 5.0.2

### Patch Changes

- Updated dependencies [[`fc992ab`](https://github.com/TanStack/virtual/commit/fc992ab00a15166311b79bd7580736cf01e8cc1a)]:
  - @tanstack/virtual-core@3.16.0

## 5.0.1

### Patch Changes

- Updated dependencies [[`99355ad`](https://github.com/TanStack/virtual/commit/99355ad1eceee6270efaa26e51f535d8d7c31ac2), [`99355ad`](https://github.com/TanStack/virtual/commit/99355ad1eceee6270efaa26e51f535d8d7c31ac2), [`99355ad`](https://github.com/TanStack/virtual/commit/99355ad1eceee6270efaa26e51f535d8d7c31ac2), [`99355ad`](https://github.com/TanStack/virtual/commit/99355ad1eceee6270efaa26e51f535d8d7c31ac2), [`99355ad`](https://github.com/TanStack/virtual/commit/99355ad1eceee6270efaa26e51f535d8d7c31ac2), [`99355ad`](https://github.com/TanStack/virtual/commit/99355ad1eceee6270efaa26e51f535d8d7c31ac2), [`99355ad`](https://github.com/TanStack/virtual/commit/99355ad1eceee6270efaa26e51f535d8d7c31ac2)]:
  - @tanstack/virtual-core@3.15.0

## 5.0.0

### Major Changes

- Angular +19 with proper lazy init ([#1158](https://github.com/TanStack/virtual/pull/1158))

## 4.0.13

### Patch Changes

- fix: capture \_didMount cleanup to remove scroll/resize listeners on destroy ([#1159](https://github.com/TanStack/virtual/pull/1159))

## 4.0.12

### Patch Changes

- Updated dependencies [[`97a204d`](https://github.com/TanStack/virtual/commit/97a204dc5526669114458685552b7569b60d2940)]:
  - @tanstack/virtual-core@3.14.0

## 4.0.11

### Patch Changes

- Updated dependencies [[`7ece2d5`](https://github.com/TanStack/virtual/commit/7ece2d5d4249b7e703c68ac497ae5545c54e7c67)]:
  - @tanstack/virtual-core@3.13.23

## 4.0.10

### Patch Changes

- Updated dependencies [[`54d771a`](https://github.com/TanStack/virtual/commit/54d771a7d4c74f6968e8132b5a85f3e04682376a), [`d3416c3`](https://github.com/TanStack/virtual/commit/d3416c386c6446957f413db2eef3211f5fdf3b5f)]:
  - @tanstack/virtual-core@3.13.22

## 4.0.9

### Patch Changes

- Updated dependencies [[`be89e29`](https://github.com/TanStack/virtual/commit/be89e293ea01654df6334dc6473b65eebed13e51)]:
  - @tanstack/virtual-core@3.13.21

## 4.0.8

### Patch Changes

- Updated dependencies [[`ff83e94`](https://github.com/TanStack/virtual/commit/ff83e949408ba8a714436fa10cafc3725a56274b)]:
  - @tanstack/virtual-core@3.13.20

## 4.0.7

### Patch Changes

- Updated dependencies [[`843109c`](https://github.com/TanStack/virtual/commit/843109c5bf780591a762f9767f3808fd15e3f94e)]:
  - @tanstack/virtual-core@3.13.19

## 4.0.6

### Patch Changes

- Updated dependencies [[`9067574`](https://github.com/TanStack/virtual/commit/9067574f1a0178d30e27bcac70853bdcbf437fec)]:
  - @tanstack/virtual-core@3.13.18

## 4.0.5

### Patch Changes

- Updated dependencies [[`21d9a46`](https://github.com/TanStack/virtual/commit/21d9a46eac034cb4299872891694965bceed526d)]:
  - @tanstack/virtual-core@3.13.17

## 4.0.4

### Patch Changes

- Updated dependencies [[`db6df21`](https://github.com/TanStack/virtual/commit/db6df212ed83dd7e4eb6450d1340c95475667b7b)]:
  - @tanstack/virtual-core@3.13.16

## 4.0.3

### Patch Changes

- Updated dependencies [[`5a273bf`](https://github.com/TanStack/virtual/commit/5a273bf0c0bc0255ca172929f021c3b6e50cb69d)]:
  - @tanstack/virtual-core@3.13.15

## 4.0.2

### Patch Changes

- Updated dependencies [[`6d9274c`](https://github.com/TanStack/virtual/commit/6d9274c3f0a9e64450b5829872079a65277bc654)]:
  - @tanstack/virtual-core@3.13.14

## 4.0.1

### Patch Changes

- Fix: Notify framework when count changes to update getTotalSize() ([#1085](https://github.com/TanStack/virtual/pull/1085))

  Fixed an issue where `getTotalSize()` would return stale values when the `count` option changed (e.g., during filtering or search operations). The virtualizer now automatically notifies the framework when measurement-affecting options change, ensuring the UI updates correctly without requiring manual `useMemo` workarounds.

  **Before**: When filtering items, the list container would maintain its previous height, causing excessive blank space (when count decreased) or inaccessible items (when count increased).

  **After**: Height updates automatically when count changes, providing the correct user experience.

  This fix applies to all framework adapters and has minimal performance impact (< 0.1ms per change).

- Updated dependencies [[`2542c5a`](https://github.com/TanStack/virtual/commit/2542c5a3d6820cea956fa3b4f94c42e3526a8d68), [`96e32a6`](https://github.com/TanStack/virtual/commit/96e32a6ffc125743a0172ea4e0fe37ac29c4187b)]:
  - @tanstack/virtual-core@3.13.13

## 4.0.0

### Major Changes

- feat(angular-virtual): add support for angular 20 ([#1040](https://github.com/TanStack/virtual/pull/1040))

  BREAKING CHANGE: minimum Angular version is now 18.1.0

## 3.13.12

### Patch Changes

- Updated dependencies [[`d21ed98`](https://github.com/TanStack/virtual/commit/d21ed98da3470b9986c9a028ed70fdf0d6189ab4)]:
  - @tanstack/virtual-core@3.13.12

## 3.13.11

### Patch Changes

- Updated dependencies [[`73fa867`](https://github.com/TanStack/virtual/commit/73fa86752599a4bffba51ec8e4ff2f8cb8283010)]:
  - @tanstack/virtual-core@3.13.11

## 3.13.10

### Patch Changes

- Updated dependencies [[`b3b7e7d`](https://github.com/TanStack/virtual/commit/b3b7e7dc8b25daeebbd2da61b3b7ae3448babbdb)]:
  - @tanstack/virtual-core@3.13.10

## 3.13.9

### Patch Changes

- Updated dependencies [[`9e33cdb`](https://github.com/TanStack/virtual/commit/9e33cdb1c8780c2f455aafc11a0aeea58b71fc69)]:
  - @tanstack/virtual-core@3.13.9

## 3.13.8

### Patch Changes

- Updated dependencies [[`60719f6`](https://github.com/TanStack/virtual/commit/60719f61b589d6f9d886e4f7c093217f6d693faf)]:
  - @tanstack/virtual-core@3.13.8

## 3.13.7

### Patch Changes

- Updated dependencies [[`e2d93c2`](https://github.com/TanStack/virtual/commit/e2d93c2dcde9ccf60f658e56edccd8d05aefeee6)]:
  - @tanstack/virtual-core@3.13.7

## 3.13.6

### Patch Changes

- Updated dependencies [[`042616f`](https://github.com/TanStack/virtual/commit/042616f39ced842470db0b4b40fca77f22454b7f)]:
  - @tanstack/virtual-core@3.13.6

## 3.13.5

### Patch Changes

- Updated dependencies [[`51656d9`](https://github.com/TanStack/virtual/commit/51656d94a2469a065e631f25ffc8ec0288d9f5ec)]:
  - @tanstack/virtual-core@3.13.5

## 3.13.4

### Patch Changes

- Updated dependencies [[`514b62d`](https://github.com/TanStack/virtual/commit/514b62d04974c2fd59fc8a68ed40f4c1a1547dd2), [`f03d814`](https://github.com/TanStack/virtual/commit/f03d8142c03ea0f5816161a4dad38ca35469841c)]:
  - @tanstack/virtual-core@3.13.4

## 3.13.3

### Patch Changes

- Updated dependencies [[`02ef309`](https://github.com/TanStack/virtual/commit/02ef3097de4a14ed4077ace2ca901dc411bf81c1)]:
  - @tanstack/virtual-core@3.13.3
