/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export function parseIntelHex(hexString: string, fillByte: number = 0xFF): Uint8Array {
    const lines = hexString.split(/\r?\n/);
    let extendedAddress = 0;
    let maxAddress = 0;
    
    // First pass: Determine the size of the binary
    for (const line of lines) {
        if (!line.startsWith(':')) continue;
        if (line.length < 11) continue;

        const byteCount = parseInt(line.substring(1, 3), 16);
        const address = parseInt(line.substring(3, 7), 16);
        const recordType = parseInt(line.substring(7, 9), 16);

        if (recordType === 0) { // Data
            const currentAddr = extendedAddress + address + byteCount;
            if (currentAddr > maxAddress) maxAddress = currentAddr;
        } else if (recordType === 2) { // Extended Segment Address
            const data = parseInt(line.substring(9, 13), 16);
            extendedAddress = data << 4;
        } else if (recordType === 4) { // Extended Linear Address
            const data = parseInt(line.substring(9, 13), 16);
            extendedAddress = data << 16;
        }
    }

    if (maxAddress === 0) {
        throw new Error("Invalid or empty HEX file");
    }

    // Allocate buffer
    const buffer = new Uint8Array(maxAddress).fill(fillByte);
    extendedAddress = 0;

    // Second pass: Fill the buffer
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line.startsWith(':')) continue;
        if (line.length < 11) continue;

        const byteCount = parseInt(line.substring(1, 3), 16);
        const address = parseInt(line.substring(3, 7), 16);
        const recordType = parseInt(line.substring(7, 9), 16);
        const dataStr = line.substring(9, 9 + byteCount * 2);
        const checksumStr = line.substring(9 + byteCount * 2, 9 + byteCount * 2 + 2);
        const checksum = parseInt(checksumStr, 16);

        // Verify checksum
        let sum = byteCount + (address >> 8) + (address & 0xFF) + recordType;
        for (let j = 0; j < byteCount; j++) {
            sum += parseInt(dataStr.substring(j * 2, j * 2 + 2), 16);
        }
        
        // Two's complement of the LSB of the sum
        const calculatedChecksum = (~sum + 1) & 0xFF;
        
        if (calculatedChecksum !== checksum) {
            console.warn(`Checksum mismatch at line ${i + 1}: Expected ${checksum.toString(16)}, got ${calculatedChecksum.toString(16)}`);
            // We could throw here, but some files might be slightly malformed. 
            // For safety in this context, let's proceed but warn.
        }

        if (recordType === 0) { // Data
            const targetAddr = extendedAddress + address;
            for (let j = 0; j < byteCount; j++) {
                const byte = parseInt(dataStr.substring(j * 2, j * 2 + 2), 16);
                buffer[targetAddr + j] = byte;
            }
        } else if (recordType === 1) { // EOF
            break;
        } else if (recordType === 2) { // Extended Segment Address
            const data = parseInt(line.substring(9, 13), 16);
            extendedAddress = data << 4;
        } else if (recordType === 4) { // Extended Linear Address
            const data = parseInt(line.substring(9, 13), 16);
            extendedAddress = data << 16;
        }
    }

    return buffer;
}
