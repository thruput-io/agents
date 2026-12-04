class AcknowledgementRequest {
	readonly text: string;

	private constructor(text: string) {
		this.text = text;
		Object.freeze(this);
	}

	static of(text: string): AcknowledgementRequest {
		return new AcknowledgementRequest(text);
	}
}

export { AcknowledgementRequest };
