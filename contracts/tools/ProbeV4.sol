// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
}

struct PoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct SwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface IPoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(PoolKey memory key, SwapParams memory params, bytes calldata hookData) external returns (int256);
    function sync(address currency) external;
    function settle() external payable returns (uint256);
    function take(address currency, address to, uint256 amount) external;
}

/// @notice Never deployed. YOALS Check injects this code into a simulated eth_call to run a real
///         Uniswap v4 swap through the PoolManager (including the pool's hook), so it can tell whether
///         a token can be bought and sold, and how many tokens actually arrive.
contract ProbeV4 {
    uint160 private constant MIN_LIMIT = 4295128740;
    uint160 private constant MAX_LIMIT = 1461446703485210103287273052203988822378723970341;

    IPoolManager private _pm;

    /// @return ok swap went through
    /// @return out amount the pool says we receive
    /// @return received amount that actually arrived (differs if the token takes a tax)
    function buy(address pm, PoolKey calldata key, address token, uint256 quoteIn)
        external
        returns (bool ok, uint256 out, uint256 received, bytes memory err)
    {
        return _run(pm, abi.encode(uint8(1), key, token, quoteIn));
    }

    function sell(address pm, PoolKey calldata key, address token, uint256 tokenIn)
        external
        returns (bool ok, uint256 out, uint256 received, bytes memory err)
    {
        return _run(pm, abi.encode(uint8(0), key, token, tokenIn));
    }

    /// @notice Buy with `quoteIn`, then sell every token that arrived, in one simulated call. Needed for
    ///         launchpads whose hook holds the liquidity as a bonding curve (e.g. Montra on Elysium): a sell
    ///         on its own can be rejected when the curve has nothing to pay it with yet.
    /// @return buyOk buy went through
    /// @return tokensOut tokens the pool said we receive
    /// @return tokensReceived tokens that actually arrived (differs if the token takes a tax)
    /// @return sellOk sell of everything received went through
    /// @return quoteBack quote coin that came back from the sell
    function roundTrip(address pm, PoolKey calldata key, address token, uint256 quoteIn)
        external
        returns (bool buyOk, uint256 tokensOut, uint256 tokensReceived, bool sellOk, uint256 quoteBack, bytes memory err)
    {
        _pm = IPoolManager(pm);
        (bool s, bytes memory r) = pm.call(abi.encodeWithSelector(IPoolManager.unlock.selector, abi.encode(uint8(2), key, token, quoteIn)));
        if (!s) return (false, 0, 0, false, 0, r);
        bytes memory inner = abi.decode(r, (bytes));
        (buyOk, tokensOut, tokensReceived, sellOk, quoteBack, err) = abi.decode(inner, (bool, uint256, uint256, bool, uint256, bytes));
    }

    function _run(address pm, bytes memory data)
        private
        returns (bool ok, uint256 out, uint256 received, bytes memory err)
    {
        _pm = IPoolManager(pm);
        (bool s, bytes memory r) = pm.call(abi.encodeWithSelector(IPoolManager.unlock.selector, data));
        if (!s) return (false, 0, 0, r);
        bytes memory inner = abi.decode(r, (bytes));
        (out, received) = abi.decode(inner, (uint256, uint256));
        return (true, out, received, "");
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(_pm), "pm");
        (uint8 mode, PoolKey memory key, address token, uint256 amountIn) = abi.decode(data, (uint8, PoolKey, address, uint256));
        address quote = key.currency0 == token ? key.currency1 : key.currency0;
        if (mode == 2) {
            (uint256 tOut, uint256 tGot) = _swap(key, quote, token, amountIn);
            // The sell runs as an external self-call so that its failure is caught and reported,
            // instead of reverting the buy result with it.
            try this.sellInside(key, token, quote, tGot) returns (uint256 qBack) {
                return abi.encode(true, tOut, tGot, true, qBack, bytes(""));
            } catch (bytes memory e) {
                return abi.encode(true, tOut, tGot, false, uint256(0), e);
            }
        }
        // mode 1 = buy (quote -> token), mode 0 = sell (token -> quote)
        (uint256 out, uint256 received) = mode == 1 ? _swap(key, quote, token, amountIn) : _swap(key, token, quote, amountIn);
        return abi.encode(out, received);
    }

    /// @dev Only callable by this contract, during a roundTrip.
    function sellInside(PoolKey calldata key, address token, address quote, uint256 amount) external returns (uint256 received) {
        require(msg.sender == address(this), "self");
        (, received) = _swap(key, token, quote, amount);
    }

    function _swap(PoolKey memory key, address payIn, address getOut, uint256 amountIn) private returns (uint256, uint256) {
        bool zeroForOne = payIn == key.currency0;

        int256 delta = _pm.swap(
            key,
            SwapParams(zeroForOne, -int256(amountIn), zeroForOne ? MIN_LIMIT : MAX_LIMIT),
            ""
        );
        int128 d0 = int128(delta >> 128);
        int128 d1 = int128(delta);
        int128 dIn = zeroForOne ? d0 : d1;
        int128 dOut = zeroForOne ? d1 : d0;
        uint256 owed = dIn < 0 ? uint256(uint128(-dIn)) : 0;
        uint256 out = dOut > 0 ? uint256(uint128(dOut)) : 0;

        if (owed > 0) {
            if (payIn == address(0)) {
                _pm.settle{value: owed}();
            } else {
                _pm.sync(payIn);
                IERC20Min(payIn).transfer(address(_pm), owed);
                _pm.settle();
            }
        }
        uint256 before = _bal(getOut);
        if (out > 0) _pm.take(getOut, address(this), out);
        uint256 received = _bal(getOut) - before;
        return (out, received);
    }

    function _bal(address c) private view returns (uint256) {
        return c == address(0) ? address(this).balance : IERC20Min(c).balanceOf(address(this));
    }

    receive() external payable {}
}
